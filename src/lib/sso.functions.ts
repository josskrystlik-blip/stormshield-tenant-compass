import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  desiredMemberships,
  emailDomain,
  extractGroups,
  normalizeDomain,
  planSync,
  ssoProviderOf,
  type OrgRole,
} from "./sso-rules";

const ROLES: OrgRole[] = ["admin", "operator", "viewer", "auditor"];

async function assertAdmin(supabase: any, userId: string, orgId: string) {
  const { data: ok } = await supabase.rpc("is_org_admin", { _user: userId, _org: orgId });
  if (!ok) throw new Error("Forbidden");
}
async function audit(
  supabase: any,
  orgId: string,
  userId: string | null,
  email: string | null,
  action: string,
  details: unknown,
) {
  await supabase.from("audit_log").insert({
    org_id: orgId,
    actor_id: userId,
    actor_email: email,
    action,
    details: details as any,
  });
}

export const saveSsoConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: { orgId: string; provider: "microsoft" | "okta"; domain: string; enabled: boolean }) => {
      if (d.provider !== "microsoft" && d.provider !== "okta") throw new Error("Invalid provider");
      return { ...d, domain: normalizeDomain(d.domain), enabled: !!d.enabled };
    },
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId, data.orgId);
    const { data: row, error } = await context.supabase
      .from("sso_connections")
      .upsert(
        {
          org_id: data.orgId,
          provider: data.provider,
          email_domain: data.domain,
          enabled: data.enabled,
        },
        { onConflict: "email_domain" },
      )
      .select()
      .single();
    if (error)
      throw new Error(
        error.code === "42501" || error.code === "23505" ? "Domain already used" : error.message,
      );
    await audit(
      context.supabase,
      data.orgId,
      context.userId,
      (context.claims.email as string) ?? null,
      "sso.connection_save",
      { provider: data.provider, domain: data.domain, enabled: data.enabled },
    );
    return row;
  });

export const deleteSsoConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { orgId: string; connectionId: string }) => d)
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId, data.orgId);
    const { error } = await context.supabase
      .from("sso_connections")
      .delete()
      .eq("id", data.connectionId)
      .eq("org_id", data.orgId);
    if (error) throw new Error(error.message);
    await audit(
      context.supabase,
      data.orgId,
      context.userId,
      (context.claims.email as string) ?? null,
      "sso.connection_delete",
      { id: data.connectionId },
    );
    return { ok: true };
  });

export const saveSsoMapping = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      orgId: string;
      connectionId: string;
      group: string;
      targetOrgId: string;
      role: OrgRole;
    }) => {
      const group = d.group?.trim();
      if (!group || group.length > 200) throw new Error("Invalid group");
      if (!ROLES.includes(d.role)) throw new Error("Invalid role");
      return { ...d, group };
    },
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId, data.orgId);
    await assertAdmin(context.supabase, context.userId, data.targetOrgId);
    const { error } = await context.supabase.from("sso_group_mappings").upsert(
      {
        connection_id: data.connectionId,
        group_name: data.group,
        target_org_id: data.targetOrgId,
        role: data.role,
      },
      { onConflict: "connection_id,group_name,target_org_id" },
    );
    if (error) throw new Error(error.message);
    await audit(
      context.supabase,
      data.orgId,
      context.userId,
      (context.claims.email as string) ?? null,
      "sso.mapping_save",
      { group: data.group, target: data.targetOrgId, role: data.role },
    );
    return { ok: true };
  });

export const deleteSsoMapping = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { orgId: string; mappingId: string }) => d)
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId, data.orgId);
    const { error } = await context.supabase
      .from("sso_group_mappings")
      .delete()
      .eq("id", data.mappingId);
    if (error) throw new Error(error.message);
    await audit(
      context.supabase,
      data.orgId,
      context.userId,
      (context.claims.email as string) ?? null,
      "sso.mapping_delete",
      { id: data.mappingId },
    );
    return { ok: true };
  });

/** Called right after an SSO sign-in: aligns the caller's SSO memberships with their IdP groups. */
export const syncSsoMemberships = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: u, error } = await supabaseAdmin.auth.admin.getUserById(context.userId);
    if (error || !u?.user) throw new Error("Unknown user");
    const user = u.user;
    const provider = ssoProviderOf(user.app_metadata?.provider as string | undefined);
    const domain = emailDomain(user.email);
    if (!provider || !domain) return { linked: false as const };
    const { data: conn } = await supabaseAdmin
      .from("sso_connections")
      .select("*")
      .eq("email_domain", domain)
      .eq("enabled", true)
      .maybeSingle();
    if (!conn || conn.provider !== provider) return { linked: false as const };
    const { data: mappings } = await supabaseAdmin
      .from("sso_group_mappings")
      .select("group_name, target_org_id, role")
      .eq("connection_id", conn.id);
    const groups = extractGroups(user.user_metadata, (user.identities ?? []) as any);
    const desired = desiredMemberships(groups, (mappings ?? []) as any);
    const { data: existing } = await supabaseAdmin
      .from("memberships")
      .select("org_id, role, source")
      .eq("user_id", user.id);
    const plan = planSync((existing ?? []) as any, desired);
    for (const m of plan.upserts) {
      await supabaseAdmin.from("memberships").upsert(
        {
          user_id: user.id,
          org_id: m.org_id,
          role: m.role,
          email: user.email ?? null,
          source: "sso",
        },
        { onConflict: "user_id,org_id" },
      );
    }
    if (plan.removals.length) {
      await supabaseAdmin
        .from("memberships")
        .delete()
        .eq("user_id", user.id)
        .eq("source", "sso")
        .in("org_id", plan.removals);
    }
    await audit(supabaseAdmin, conn.org_id, user.id, user.email ?? null, "sso.sync", {
      provider,
      groups: groups.length,
      granted: plan.upserts,
      removed: plan.removals,
    });
    return { linked: true as const, groups: groups.length, memberships: desired.size };
  });
