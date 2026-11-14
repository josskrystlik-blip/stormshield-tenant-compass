import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Kind = "partner" | "customer";
type Role = "admin" | "operator" | "viewer" | "auditor";

async function audit(
  supabase: any,
  orgId: string,
  userId: string,
  email: string | undefined,
  action: string,
  details: unknown,
) {
  await supabase.from("audit_log").insert({
    org_id: orgId,
    actor_id: userId,
    actor_email: email ?? null,
    action,
    details: details as any,
  });
}

async function inviteInternal(
  orgId: string,
  email: string,
  role: Role,
  origin: string,
  invitedBy: string,
  supabase: any,
) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const normalized = email.trim().toLowerCase();
  // Existing account? attach membership directly.
  const { data: list } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const existing = list?.users.find((u) => u.email?.toLowerCase() === normalized);
  if (existing) {
    await supabaseAdmin
      .from("memberships")
      .upsert(
        { user_id: existing.id, org_id: orgId, role, email: normalized },
        { onConflict: "user_id,org_id" },
      );
    return { invited: false };
  }
  const { error: invErr } = await supabase
    .from("invitations")
    .insert({ org_id: orgId, email: normalized, role, invited_by: invitedBy });
  if (invErr) throw new Error(invErr.message);
  const { error } = await supabaseAdmin.auth.admin.inviteUserByEmail(normalized, {
    redirectTo: `${origin}/reset-password`,
  });
  if (error) throw new Error(error.message);
  return { invited: true };
}

async function assertCanManage(supabase: any, userId: string, orgId: string) {
  const { data: ok } = await supabase.rpc("can_manage_org", { _user: userId, _org: orgId });
  if (!ok) throw new Error("Forbidden");
}

async function getMode(
  supabase: any,
  orgId: string,
): Promise<{ mode: "mock" | "live"; sep: string | null }> {
  const { data } = await supabase
    .from("organizations")
    .select("api_mode, sep_tenant_id")
    .eq("id", orgId)
    .single();
  return { mode: data?.api_mode ?? "mock", sep: data?.sep_tenant_id ?? null };
}

export const createOrganization = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      parentId: string;
      name: string;
      kind: Kind;
      adminEmail: string;
      isTest: boolean;
      expiresDays?: number;
      apiMode: "mock" | "live";
      origin: string;
    }) => {
      if (!d.name?.trim() || d.name.length > 120) throw new Error("Invalid name");
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.adminEmail)) throw new Error("Invalid email");
      return d;
    },
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId, claims } = context;
    let sepTenantId: string | null = null;
    if (data.kind === "customer" && data.apiMode === "live") {
      const { sepFetch } = await import("./sep-live.server");
      const t = await sepFetch<{ tenant_id: string }>("/api/v1/platform-admin/tenants", {
        method: "POST",
        body: { display_name: data.name },
      });
      sepTenantId = t.tenant_id;
      await sepFetch(`/api/v1/platform-admin/tenants/${sepTenantId}/admin`, {
        method: "POST",
        body: { email: data.adminEmail },
      });
    } else if (data.kind === "customer") {
      sepTenantId = crypto.randomUUID();
    }
    const { data: org, error } = await supabase
      .from("organizations")
      .insert({
        name: data.name.trim(),
        kind: data.kind,
        parent_id: data.parentId,
        is_test: data.isTest,
        expires_at: data.isTest
          ? new Date(Date.now() + (data.expiresDays ?? 30) * 86400000).toISOString()
          : null,
        api_mode: data.apiMode,
        sep_tenant_id: sepTenantId,
        contact_email: data.adminEmail,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    if (data.kind === "customer") {
      await supabase.from("module_configs").insert([
        { org_id: org.id, module: "kas", config: { enable: false } },
        { org_id: org.id, module: "dke", config: { enable: false } },
        {
          org_id: org.id,
          module: "logs",
          config: { enable: true, export_url: `${data.origin}/api/public/logs/ingest/${org.id}` },
        },
      ]);
    }
    await inviteInternal(org.id, data.adminEmail, "admin", data.origin, userId, supabase);
    await audit(supabase, data.parentId, userId, claims.email as string, "org.create", {
      id: org.id,
      name: org.name,
      kind: org.kind,
    });
    return { id: org.id };
  });

export const inviteUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { orgId: string; email: string; role: Role; origin: string }) => {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email)) throw new Error("Invalid email");
    return d;
  })
  .handler(async ({ data, context }) => {
    const { data: ok } = await context.supabase.rpc("is_org_admin", {
      _user: context.userId,
      _org: data.orgId,
    });
    if (!ok) throw new Error("Forbidden");
    const r = await inviteInternal(
      data.orgId,
      data.email,
      data.role,
      data.origin,
      context.userId,
      context.supabase,
    );
    await audit(
      context.supabase,
      data.orgId,
      context.userId,
      context.claims.email as string,
      "user.invite",
      { email: data.email, role: data.role },
    );
    return r;
  });

export const createKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      orgId: string;
      module: string;
      displayName: string;
      algorithm: string;
      length: number;
      usages: string[];
    }) => d,
  )
  .handler(async ({ data, context }) => {
    await assertCanManage(context.supabase, context.userId, data.orgId);
    const { mode, sep } = await getMode(context.supabase, data.orgId);
    if (mode === "live") {
      const { sepFetch } = await import("./sep-live.server");
      await sepFetch(`/api/v1/${sep}/admin/${data.module}/keys`, {
        method: "POST",
        body: {
          display_name: data.displayName,
          algorithm: { name: data.algorithm, parameters: { length: data.length } },
          usages: data.usages,
        },
      });
    }
    const { error } = await context.supabase.from("sep_keys").insert({
      org_id: data.orgId,
      module: data.module,
      display_name: data.displayName,
      algorithm: data.algorithm,
      key_length: data.length,
      usages: data.usages,
    });
    if (error) throw new Error(error.message);
    await audit(
      context.supabase,
      data.orgId,
      context.userId,
      context.claims.email as string,
      "key.create",
      data,
    );
    return { ok: true };
  });

export const updateKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: { orgId: string; keyId: string; action: "rotate" | "enable" | "disable" }) => d,
  )
  .handler(async ({ data, context }) => {
    await assertCanManage(context.supabase, context.userId, data.orgId);
    const { data: key, error } = await context.supabase
      .from("sep_keys")
      .select("*")
      .eq("id", data.keyId)
      .eq("org_id", data.orgId)
      .single();
    if (error || !key) throw new Error("Key not found");
    const { mode, sep } = await getMode(context.supabase, data.orgId);
    if (mode === "live") {
      const { sepFetch } = await import("./sep-live.server");
      if (data.action === "rotate")
        await sepFetch(`/api/v1/${sep}/admin/${key.module}/keys/${key.id}/versions`, {
          method: "POST",
          body: {},
        });
      else
        await sepFetch(`/api/v1/${sep}/admin/${key.module}/keys/${key.id}`, {
          method: "PATCH",
          body: { status: data.action === "enable" ? "active" : "disabled" },
        });
    }
    const patch =
      data.action === "rotate"
        ? {
            version_count: key.version_count + 1,
            updated_at: new Date().toISOString(),
            rotated_at: new Date().toISOString(),
          }
        : {
            status: data.action === "enable" ? "active" : "disabled",
            updated_at: new Date().toISOString(),
          };
    const { error: e2 } = await context.supabase.from("sep_keys").update(patch).eq("id", key.id);
    if (e2) throw new Error(e2.message);
    await audit(
      context.supabase,
      data.orgId,
      context.userId,
      context.claims.email as string,
      `key.${data.action}`,
      { key: key.display_name },
    );
    return { ok: true };
  });

export const saveModuleConfig = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: { orgId: string; module: "kas" | "dke" | "logs"; config: Record<string, unknown> }) => d,
  )
  .handler(async ({ data, context }) => {
    await assertCanManage(context.supabase, context.userId, data.orgId);
    const { mode, sep } = await getMode(context.supabase, data.orgId);
    if (mode === "live") {
      const { sepFetch } = await import("./sep-live.server");
      await sepFetch(`/api/v1/${sep}/admin/${data.module}/conf`, {
        method: "PATCH",
        body: data.config,
      });
    }
    const { error } = await context.supabase.from("module_configs").upsert({
      org_id: data.orgId,
      module: data.module,
      config: data.config as any,
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
    await audit(
      context.supabase,
      data.orgId,
      context.userId,
      context.claims.email as string,
      `conf.${data.module}`,
      data.config,
    );
    return { ok: true };
  });

export const testSiemDestination = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { destId: string }) => d)
  .handler(async ({ data, context }) => {
    const { data: dest } = await context.supabase
      .from("siem_destinations")
      .select("*")
      .eq("id", data.destId)
      .single();
    if (!dest) throw new Error("Not found");
    const { data: ok } = await context.supabase.rpc("can_manage_org", {
      _user: context.userId,
      _org: dest.org_id,
    });
    if (!ok) throw new Error("Forbidden");
    const { forwardToSiem } = await import("./siem.server");
    const status = await forwardToSiem(dest, [
      {
        operation: "test",
        outcome: "success",
        occurred_at: new Date().toISOString(),
        org_id: dest.org_id,
      },
    ]);
    await context.supabase
      .from("siem_destinations")
      .update({ last_status: status, last_sent_at: new Date().toISOString() })
      .eq("id", dest.id);
    return { status };
  });

export const manageTestTenant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { orgId: string; action: "extend" | "convert" }) => {
    if (d.action !== "extend" && d.action !== "convert") throw new Error("Invalid action");
    return d;
  })
  .handler(async ({ data, context }) => {
    const { data: ok } = await context.supabase.rpc("is_org_admin", {
      _user: context.userId,
      _org: data.orgId,
    });
    if (!ok) throw new Error("Forbidden");
    const { data: org, error } = await context.supabase
      .from("organizations")
      .select("id, is_test, expires_at, parent_id")
      .eq("id", data.orgId)
      .single();
    if (error || !org) throw new Error("Not found");
    if (!org.is_test) throw new Error("Not a test tenant");
    const { extendedExpiry } = await import("./tenant-lifecycle");
    const patch =
      data.action === "extend"
        ? { expires_at: extendedExpiry(org.expires_at), status: "active" }
        : { is_test: false, expires_at: null, status: "active" };
    const { error: e2 } = await context.supabase
      .from("organizations")
      .update(patch)
      .eq("id", org.id);
    if (e2) throw new Error(e2.message);
    await audit(
      context.supabase,
      org.parent_id ?? org.id,
      context.userId,
      context.claims.email as string,
      `org.${data.action}`,
      { id: org.id, ...patch },
    );
    return patch;
  });

export const setKeyRotation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { orgId: string; keyId: string; days: number | null }) => {
    if (d.days !== null && (!Number.isInteger(d.days) || d.days < 7 || d.days > 730))
      throw new Error("Invalid rotation period");
    return d;
  })
  .handler(async ({ data, context }) => {
    await assertCanManage(context.supabase, context.userId, data.orgId);
    const { error } = await context.supabase
      .from("sep_keys")
      .update({ rotation_days: data.days })
      .eq("id", data.keyId)
      .eq("org_id", data.orgId);
    if (error) throw new Error(error.message);
    await audit(
      context.supabase,
      data.orgId,
      context.userId,
      context.claims.email as string,
      "key.rotation_policy",
      { key: data.keyId, days: data.days },
    );
    return { ok: true };
  });

export const exportAuditToSiem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { orgId: string; sinceDays: number }) => {
    if (!Number.isInteger(d.sinceDays) || d.sinceDays < 1 || d.sinceDays > 365)
      throw new Error("Invalid period");
    return d;
  })
  .handler(async ({ data, context }) => {
    const { data: ok } = await context.supabase.rpc("is_org_admin", {
      _user: context.userId,
      _org: data.orgId,
    });
    if (!ok) throw new Error("Forbidden");
    const since = new Date(Date.now() - data.sinceDays * 86400000).toISOString();
    const { data: rows } = await context.supabase
      .from("audit_log")
      .select("created_at, actor_email, action, details")
      .eq("org_id", data.orgId)
      .gte("created_at", since)
      .limit(5000);
    const { data: dests } = await context.supabase
      .from("siem_destinations")
      .select("*")
      .eq("org_id", data.orgId)
      .eq("enabled", true);
    if (!dests?.length) throw new Error("No SIEM destination");
    const { forwardToSiem } = await import("./siem.server");
    const events = (rows ?? []).map((r: any) => ({
      operation: `audit.${r.action}`,
      outcome: "success",
      occurred_at: r.created_at,
      org_id: data.orgId,
      actor: r.actor_email,
      details: r.details,
    }));
    const results = await Promise.all(dests.map((d: any) => forwardToSiem(d, events)));
    await audit(
      context.supabase,
      data.orgId,
      context.userId,
      context.claims.email as string,
      "audit.export_siem",
      { count: events.length, results },
    );
    return { sent: events.length, results };
  });
