import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const meQuery = queryOptions({
  queryKey: ["me"],
  queryFn: async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;
    const { data: memberships } = await supabase
      .from("memberships")
      .select("org_id, role")
      .eq("user_id", user.id);
    return { user, memberships: memberships ?? [] };
  },
});

// ingest_token is not readable directly; managers fetch it via get_ingest_token.
const ORG_COLUMNS =
  "id, name, kind, parent_id, is_demo, is_test, expires_at, status, sep_tenant_id, api_mode, mfa_required, contact_email, created_at";

export const orgsQuery = queryOptions({
  queryKey: ["orgs"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("organizations")
      .select(ORG_COLUMNS)
      .order("kind")
      .order("name");
    if (error) throw error;
    return data;
  },
});

export const orgQuery = (id: string) =>
  queryOptions({
    queryKey: ["org", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("organizations")
        .select(ORG_COLUMNS)
        .eq("id", id)
        .single();
      if (error) throw error;
      return data;
    },
  });

export const keysQuery = (orgId: string) =>
  queryOptions({
    queryKey: ["keys", orgId],
    queryFn: async () =>
      (await supabase.from("sep_keys").select("*").eq("org_id", orgId).order("created_at")).data ??
      [],
  });

export const confQuery = (orgId: string) =>
  queryOptions({
    queryKey: ["conf", orgId],
    queryFn: async () =>
      (await supabase.from("module_configs").select("*").eq("org_id", orgId)).data ?? [],
  });

export const usageQuery = (orgIds: string[], day?: string) =>
  queryOptions({
    queryKey: ["usage", orgIds, day ?? "history"],
    refetchInterval: 60000,
    queryFn: async () => {
      if (!orgIds.length) return [];
      const end = day ? new Date(`${day}T00:00:00Z`).getTime() + 86400000 : Date.now();
      const since = new Date(day ? end - 86400000 : end - 30 * 86400000).toISOString();
      const all: import("@/lib/log-statistics").UsageCounter[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase
          .from("usage_counters")
          .select("*")
          .in("org_id", orgIds)
          .gte("bucket", since)
          .lt("bucket", new Date(end).toISOString())
          .order("bucket")
          .order("org_id")
          .order("module")
          .order("operation")
          .order("outcome")
          .order("metric")
          .range(from, from + 999);
        if (error) throw error;
        all.push(...(data ?? []));
        if (!data || data.length < 1000) break;
      }
      return all;
    },
  });

export const siemQuery = (orgId: string) =>
  queryOptions({
    queryKey: ["siem", orgId],
    queryFn: async () =>
      (await supabase.from("siem_destinations").select("*").eq("org_id", orgId).order("created_at"))
        .data ?? [],
  });

export const membersQuery = (orgId: string) =>
  queryOptions({
    queryKey: ["members", orgId],
    queryFn: async () => {
      const [m, i] = await Promise.all([
        supabase.from("memberships").select("*").eq("org_id", orgId),
        supabase.from("invitations").select("*").eq("org_id", orgId).is("accepted_at", null),
      ]);
      return { members: m.data ?? [], invitations: i.data ?? [] };
    },
  });

export const auditQuery = (orgId: string) =>
  queryOptions({
    queryKey: ["audit", orgId],
    queryFn: async () =>
      (
        await supabase
          .from("audit_log")
          .select("*")
          .eq("org_id", orgId)
          .order("created_at", { ascending: false })
          .limit(200)
      ).data ?? [],
  });
