import { queryOptions } from "@tanstack/react-query";
import { authFetch } from "./firebase.ts";
import { getActiveAuthMode } from "./auth-mode.tsx";
import {
  demoAddSiem,
  demoCreateKey,
  demoCreateOrg,
  demoCreateSelfPartner,
  demoDeleteSiem,
  demoDeleteSsoConnection,
  demoDeleteSsoMapping,
  demoExportAuditToSiem,
  demoGetWizardBriefing,
  demoInviteUser,
  demoKmaasCerts,
  demoKmaasDkeKey,
  demoKmaasHealth,
  demoKmaasStatus,
  demoManageTestTenant,
  demoRemoveMember,
  demoRevokeInvitation,
  demoRotateIngestToken,
  demoSaveConfig,
  demoSaveSsoConnection,
  demoSaveSsoMapping,
  demoSetKeyRotation,
  demoSyncKeys,
  demoTestSiem,
  demoToggleMfa,
  demoUpdateKey,
  demoUpdateMemberRole,
  demoUpdateOrgApiMode,
  demoUpdateOrgQuota,
  demoUpdateSiem,
  demoUpdateWizardState,
  getDemoState,
} from "./demo-store.ts";
import type { WizardBriefingResult } from "./wizard-rules.ts";
import { monthRangeForKey } from "./quota-rules.ts";
import type {
  ApiMode,
  ConsoleAuditRow,
  ConsoleInvitation,
  ConsoleKey,
  ConsoleMeResponse,
  ConsoleMembership,
  ConsoleModuleConfig,
  ConsoleOrg,
  ConsoleSiemDestination,
  ConsoleSsoConnection,
  ConsoleSsoMapping,
  OrgKind,
  OrgRole,
  UserWizardState,
} from "./console-types.ts";
import type { UsageCounter } from "./log-statistics.ts";

async function callServer<T>(payload: Record<string, unknown>): Promise<T> {
  const res = await authFetch("/api/console/action", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error ?? `Request failed (${res.status})`);
  }
  return data;
}

function isDemo(): boolean {
  return getActiveAuthMode() === "demo";
}

export const consoleMeQuery = queryOptions({
  queryKey: ["console", "me"],
  queryFn: async (): Promise<ConsoleMeResponse | null> => {
    if (isDemo()) {
      const s = getDemoState();
      return {
        user: s.user,
        memberships: s.memberships
          .filter((m) => m.user_id === s.user.uid)
          .map((m) => ({ org_id: m.org_id, role: m.role })),
      };
    }
    if (getActiveAuthMode() !== "firebase") return null;
    return callServer<ConsoleMeResponse>({ action: "me" });
  },
});

export const consoleOrgsQuery = queryOptions({
  queryKey: ["console", "orgs"],
  queryFn: async (): Promise<ConsoleOrg[]> => {
    if (isDemo()) return [...getDemoState().orgs];
    if (getActiveAuthMode() !== "firebase") return [];
    const data = await callServer<{ orgs: ConsoleOrg[] }>({ action: "orgs.list" });
    return data.orgs;
  },
});

export const consoleOrgQuery = (orgId: string) =>
  queryOptions({
    queryKey: ["console", "org", orgId],
    queryFn: async (): Promise<ConsoleOrg> => {
      if (isDemo()) {
        const found = getDemoState().orgs.find((o) => o.id === orgId);
        if (!found) throw new Error("Not found");
        return { ...found };
      }
      const data = await callServer<{ org: ConsoleOrg }>({ action: "org.get", orgId });
      return data.org;
    },
  });

export interface KmaasConfigStatusResponse {
  mode: "server" | "demo";
  configured: boolean;
  apiUrlConfigured: boolean;
  apiKeyNameConfigured: boolean;
  apiKeyValueConfigured: boolean;
  apiBaseUrl: string | null;
  keyVersionNoPrefix: boolean;
  authScheme: "basic";
}

export interface OrgKmaasInfoResponse {
  mode: "server" | "demo";
  sepTenantId: string | null;
  apiMode: ApiMode;
  apiBaseUrl: string | null;
  tenantUrl: string | null;
  serverConfigured: boolean;
}

export const consoleKmaasConfigStatusQuery = queryOptions({
  queryKey: ["console", "kmaas-config-status"],
  queryFn: async (): Promise<KmaasConfigStatusResponse> => {
    if (isDemo()) {
      return {
        mode: "demo",
        configured: false,
        apiUrlConfigured: false,
        apiKeyNameConfigured: false,
        apiKeyValueConfigured: false,
        apiBaseUrl: null,
        keyVersionNoPrefix: false,
        authScheme: "basic",
      };
    }
    return callServer<KmaasConfigStatusResponse>({ action: "kmaas.config_status" });
  },
});

export const consoleOrgKmaasInfoQuery = (orgId: string) =>
  queryOptions({
    queryKey: ["console", "org-kmaas-info", orgId],
    queryFn: async (): Promise<OrgKmaasInfoResponse> => {
      if (isDemo()) {
        const found = getDemoState().orgs.find((o) => o.id === orgId);
        if (!found) throw new Error("Not found");
        return {
          mode: "demo",
          sepTenantId: found.sep_tenant_id,
          apiMode: found.api_mode,
          apiBaseUrl: null,
          tenantUrl: null,
          serverConfigured: false,
        };
      }
      return callServer<OrgKmaasInfoResponse>({ action: "org.kmaas_info", orgId });
    },
  });

export const consoleKeysQuery = (orgId: string) =>
  queryOptions({
    queryKey: ["console", "keys", orgId],
    queryFn: async (): Promise<ConsoleKey[]> => {
      if (isDemo())
        return getDemoState()
          .keys.filter((k) => k.org_id === orgId)
          .map((k) => ({ ...k }));
      const data = await callServer<{ keys: ConsoleKey[] }>({ action: "keys.list", orgId });
      return data.keys;
    },
  });

export const consoleConfigsQuery = (orgId: string) =>
  queryOptions({
    queryKey: ["console", "configs", orgId],
    queryFn: async (): Promise<ConsoleModuleConfig[]> => {
      if (isDemo()) {
        return getDemoState()
          .configs.filter((c) => c.org_id === orgId)
          .map((c) => ({ ...c }));
      }
      const data = await callServer<{ configs: ConsoleModuleConfig[] }>({
        action: "configs.list",
        orgId,
      });
      return data.configs;
    },
  });

export const consoleIngestTokenQuery = (orgId: string) =>
  queryOptions({
    queryKey: ["console", "ingest-token", orgId],
    queryFn: async (): Promise<string> => {
      if (isDemo()) return getDemoState().ingestTokens[orgId] ?? "";
      const data = await callServer<{ token: string }>({ action: "ingest.get", orgId });
      return data.token;
    },
  });

export const consoleUsageQuery = (orgIds: string[], day?: string) =>
  queryOptions({
    queryKey: ["console", "usage", orgIds, day ?? "history"],
    queryFn: async (): Promise<UsageCounter[]> => {
      if (!orgIds.length) return [];
      if (isDemo()) {
        const set = new Set(orgIds);
        const endMs = day ? new Date(`${day}T00:00:00Z`).getTime() + 86400000 : Date.now();
        const startMs = day ? endMs - 86400000 : endMs - 30 * 86400000;
        return getDemoState().usage.filter((u) => {
          if (!set.has(u.org_id)) return false;
          const t = Date.parse(u.bucket);
          return t >= startMs && t < endMs;
        });
      }
      const data = await callServer<{ usage: UsageCounter[] }>({
        action: "usage.list",
        orgIds,
        ...(day ? { day } : {}),
      });
      return data.usage;
    },
  });

export const consoleGeoUsageQuery = (orgIds: string[], days: number = 30) =>
  queryOptions({
    queryKey: ["console", "geo-usage", orgIds, days],
    queryFn: async (): Promise<UsageCounter[]> => {
      if (!orgIds.length) return [];
      if (isDemo()) {
        const set = new Set(orgIds);
        const endMs = Date.now();
        const startMs = endMs - days * 86400000;
        return getDemoState().usage.filter((u) => {
          if (u.metric !== "geo" || !set.has(u.org_id)) return false;
          const t = Date.parse(u.bucket);
          return t >= startMs && t <= endMs;
        });
      }
      const data = await callServer<{ usage: UsageCounter[] }>({
        action: "usage.geo",
        orgIds,
        days,
      });
      return data.usage;
    },
  });

export const consoleMonthlyOpsQuery = (orgIds: string[], month?: string) =>
  queryOptions({
    queryKey: ["console", "monthly-ops", orgIds, month ?? "current"],
    queryFn: async (): Promise<Record<string, number>> => {
      if (!orgIds.length) return {};
      if (isDemo()) {
        const set = new Set(orgIds);
        const range = monthRangeForKey(month);
        const startMs = Date.parse(range.start);
        const endMs = Date.parse(range.end);
        const totals: Record<string, number> = {};
        for (const u of getDemoState().usage) {
          if (u.metric !== "operations" || !set.has(u.org_id)) continue;
          const t = Date.parse(u.bucket);
          if (t >= startMs && t < endMs) {
            totals[u.org_id] = (totals[u.org_id] ?? 0) + u.count;
          }
        }
        return totals;
      }
      const data = await callServer<{ totals: Record<string, number> }>({
        action: "usage.monthly",
        orgIds,
        ...(month ? { month } : {}),
      });
      return data.totals;
    },
  });

export const consoleSiemQuery = (orgId: string) =>
  queryOptions({
    queryKey: ["console", "siem", orgId],
    queryFn: async (): Promise<ConsoleSiemDestination[]> => {
      if (isDemo())
        return getDemoState()
          .siem.filter((d) => d.org_id === orgId)
          .map((d) => ({ ...d }));
      const data = await callServer<{ destinations: ConsoleSiemDestination[] }>({
        action: "siem.list",
        orgId,
      });
      return data.destinations;
    },
  });

export const consoleMembersQuery = (orgId: string) =>
  queryOptions({
    queryKey: ["console", "members", orgId],
    queryFn: async (): Promise<{
      members: ConsoleMembership[];
      invitations: ConsoleInvitation[];
    }> => {
      if (isDemo()) {
        const s = getDemoState();
        return {
          members: s.memberships.filter((m) => m.org_id === orgId),
          invitations: s.invitations.filter((i) => i.org_id === orgId && !i.accepted_at),
        };
      }
      return callServer<{ members: ConsoleMembership[]; invitations: ConsoleInvitation[] }>({
        action: "members.list",
        orgId,
      });
    },
  });

export const consoleAuditQuery = (orgId: string) =>
  queryOptions({
    queryKey: ["console", "audit", orgId],
    queryFn: async (): Promise<ConsoleAuditRow[]> => {
      if (isDemo()) return getDemoState().audit.filter((a) => a.org_id === orgId);
      const data = await callServer<{ rows: ConsoleAuditRow[] }>({ action: "audit.list", orgId });
      return data.rows;
    },
  });

export const consoleSsoQuery = (orgId: string) =>
  queryOptions({
    queryKey: ["console", "sso", orgId],
    queryFn: async (): Promise<{
      connections: ConsoleSsoConnection[];
      mappings: ConsoleSsoMapping[];
    }> => {
      if (isDemo()) {
        const s = getDemoState();
        const connections = s.ssoConnections.filter((c) => c.org_id === orgId);
        const connIds = new Set(connections.map((c) => c.id));
        const mappings = s.ssoMappings.filter((m) => connIds.has(m.connection_id));
        return { connections, mappings };
      }
      return callServer<{ connections: ConsoleSsoConnection[]; mappings: ConsoleSsoMapping[] }>({
        action: "sso.list",
        orgId,
      });
    },
  });

export const consoleWizardBriefingQuery = queryOptions({
  queryKey: ["console", "wizard-briefing"],
  queryFn: async (): Promise<WizardBriefingResult | null> => {
    if (isDemo()) return demoGetWizardBriefing();
    if (getActiveAuthMode() !== "firebase") return null;
    const data = await callServer<{ briefing: WizardBriefingResult }>({
      action: "wizard.briefing",
    });
    return data.briefing;
  },
});

export const consoleMutations = {
  async createOrg(input: {
    parentId: string;
    name: string;
    kind: Exclude<OrgKind, "platform">;
    adminEmail: string;
    isTest: boolean;
    expiresDays?: number;
    apiMode: ApiMode;
    monthlyQuotaOps?: number | null;
  }) {
    if (isDemo()) return demoCreateOrg(input);
    const data = await callServer<{ org: ConsoleOrg }>({ action: "org.create", ...input });
    return data.org;
  },
  async updateQuota(orgId: string, monthlyQuotaOps: number | null) {
    if (isDemo()) return demoUpdateOrgQuota(orgId, monthlyQuotaOps);
    const data = await callServer<{ org: ConsoleOrg }>({
      action: "org.quota",
      orgId,
      monthlyQuotaOps,
    });
    return data.org;
  },
  async updateApiMode(orgId: string, apiMode: ApiMode) {
    if (isDemo()) return demoUpdateOrgApiMode(orgId, apiMode);
    const data = await callServer<{ org: ConsoleOrg }>({
      action: "org.api_mode",
      orgId,
      apiMode,
    });
    return data.org;
  },
  async toggleMfa(orgId: string, mfaRequired: boolean) {
    if (isDemo()) return demoToggleMfa(orgId, mfaRequired);
    const data = await callServer<{ org: ConsoleOrg }>({
      action: "org.mfa",
      orgId,
      mfaRequired,
    });
    return data.org;
  },
  async manageTestTenant(orgId: string, op: "extend" | "convert" | "suspend") {
    if (isDemo()) return demoManageTestTenant(orgId, op);
    const data = await callServer<{ org: ConsoleOrg }>({ action: "tenant.manage", orgId, op });
    return data.org;
  },
  async createKey(
    orgId: string,
    module: "kas" | "dke" | "crypto" | "kacls",
    displayName: string,
    algorithm: string,
  ) {
    if (isDemo()) return demoCreateKey(orgId, module, displayName, algorithm);
    const data = await callServer<{ key: ConsoleKey }>({
      action: "key.create",
      orgId,
      module,
      displayName,
      algorithm,
    });
    return data.key;
  },
  async syncKeys(orgId: string) {
    if (isDemo()) return demoSyncKeys(orgId);
    return callServer<{
      mode: "mock" | "live";
      imported: number;
      updated: number;
      total: number;
      keys: ConsoleKey[];
    }>({ action: "keys.sync", orgId });
  },
  async kmaasHealth(orgId: string) {
    if (isDemo()) return demoKmaasHealth();
    return callServer<{ mode: "mock" | "live"; ok: boolean; payload: Record<string, unknown> }>({
      action: "kmaas.health",
      orgId,
    });
  },
  async kmaasStatus(orgId: string) {
    if (isDemo()) return demoKmaasStatus(orgId);
    return callServer<{ mode: "mock" | "live"; ok: boolean; payload: Record<string, unknown> }>({
      action: "kmaas.status",
      orgId,
    });
  },
  async kmaasCerts(orgId: string) {
    if (isDemo()) return demoKmaasCerts(orgId);
    return callServer<{ mode: "mock" | "live"; payload: unknown }>({
      action: "kmaas.certs",
      orgId,
    });
  },
  async kmaasDkeKey(orgId: string, keyId: string) {
    if (isDemo()) return demoKmaasDkeKey(orgId, keyId);
    return callServer<{ mode: "mock" | "live"; payload: Record<string, unknown> }>({
      action: "kmaas.dke_key",
      orgId,
      keyId,
    });
  },
  async updateKey(orgId: string, keyId: string, op: "rotate" | "enable" | "disable") {
    if (isDemo()) return demoUpdateKey(orgId, keyId, op);
    const data = await callServer<{ key: ConsoleKey }>({
      action: "key.update",
      orgId,
      keyId,
      op,
    });
    return data.key;
  },
  async setKeyRotation(orgId: string, keyId: string, rotationDays: number | null) {
    if (isDemo()) return demoSetKeyRotation(orgId, keyId, rotationDays);
    const data = await callServer<{ key: ConsoleKey }>({
      action: "key.rotation",
      orgId,
      keyId,
      rotationDays,
    });
    return data.key;
  },
  async saveConfig(
    orgId: string,
    module: "kas" | "dke" | "logs" | "kacls",
    config: Record<string, unknown>,
  ) {
    if (isDemo()) return demoSaveConfig(orgId, module, config);
    return callServer<{ ok: true }>({ action: "config.save", orgId, module, config });
  },
  async rotateIngestToken(orgId: string) {
    if (isDemo()) return demoRotateIngestToken(orgId);
    const data = await callServer<{ token: string }>({ action: "ingest.rotate", orgId });
    return data.token;
  },
  async addSiem(
    orgId: string,
    dest: { name: string; kind: string; endpoint: string; format: string },
  ) {
    if (isDemo()) return demoAddSiem(orgId, dest);
    const data = await callServer<{ destination: ConsoleSiemDestination }>({
      action: "siem.add",
      orgId,
      ...dest,
    });
    return data.destination;
  },
  async updateSiem(
    orgId: string,
    id: string,
    patch: { name?: string; kind?: string; endpoint?: string; format?: string; enabled?: boolean },
  ) {
    if (isDemo()) return demoUpdateSiem(orgId, id, patch);
    const data = await callServer<{ destination: ConsoleSiemDestination }>({
      action: "siem.update",
      orgId,
      id,
      ...patch,
    });
    return data.destination;
  },
  async deleteSiem(orgId: string, id: string) {
    if (isDemo()) return demoDeleteSiem(orgId, id);
    return callServer<{ ok: true }>({ action: "siem.delete", orgId, id });
  },
  async testSiem(orgId: string, id: string) {
    if (isDemo()) return demoTestSiem(orgId, id);
    return callServer<{ status: string }>({ action: "siem.test", orgId, id });
  },
  async exportAuditToSiem(orgId: string, sinceDays: number | null) {
    if (isDemo()) return demoExportAuditToSiem(orgId, sinceDays);
    return callServer<{ sent: number; results: { name: string; status: string }[] }>({
      action: "audit.export_siem",
      orgId,
      sinceDays,
    });
  },
  async inviteUser(orgId: string, email: string, role: OrgRole) {
    if (isDemo()) return demoInviteUser(orgId, email, role);
    return callServer<{ invited: boolean }>({ action: "member.invite", orgId, email, role });
  },
  async updateMemberRole(orgId: string, membershipId: string, role: OrgRole) {
    if (isDemo()) return demoUpdateMemberRole(orgId, membershipId, role);
    return callServer<{ ok: true }>({ action: "member.role_update", orgId, membershipId, role });
  },
  async removeMember(orgId: string, membershipId: string) {
    if (isDemo()) return demoRemoveMember(orgId, membershipId);
    return callServer<{ ok: true }>({ action: "member.remove", orgId, membershipId });
  },
  async revokeInvitation(orgId: string, invitationId: string) {
    if (isDemo()) return demoRevokeInvitation(orgId, invitationId);
    return callServer<{ ok: true }>({ action: "invitation.revoke", orgId, invitationId });
  },
  async createSelfPartner(name: string) {
    if (isDemo()) return demoCreateSelfPartner(name);
    const data = await callServer<{ org: ConsoleOrg }>({ action: "partner.self_create", name });
    return data.org;
  },
  async saveSsoConnection(
    orgId: string,
    provider: "microsoft" | "okta",
    domain: string,
    enabled: boolean,
  ) {
    if (isDemo()) return demoSaveSsoConnection(orgId, provider, domain, enabled);
    const data = await callServer<{ connection: ConsoleSsoConnection }>({
      action: "sso.connection.save",
      orgId,
      provider,
      domain,
      enabled,
    });
    return data.connection;
  },
  async deleteSsoConnection(orgId: string, connectionId: string) {
    if (isDemo()) return demoDeleteSsoConnection(orgId, connectionId);
    return callServer<{ ok: true }>({ action: "sso.connection.delete", orgId, connectionId });
  },
  async saveSsoMapping(
    orgId: string,
    connectionId: string,
    group: string,
    targetOrgId: string,
    role: OrgRole,
  ) {
    if (isDemo()) return demoSaveSsoMapping(orgId, connectionId, group, targetOrgId, role);
    return callServer<{ ok: true }>({
      action: "sso.mapping.save",
      orgId,
      connectionId,
      group,
      targetOrgId,
      role,
    });
  },
  async deleteSsoMapping(orgId: string, mappingId: string) {
    if (isDemo()) return demoDeleteSsoMapping(orgId, mappingId);
    return callServer<{ ok: true }>({ action: "sso.mapping.delete", orgId, mappingId });
  },
  async updateWizardState(patch: {
    completeOnboarding?: boolean;
    resetOnboarding?: boolean;
    onboardingStep?: number;
    snoozeAlertId?: string;
    snoozeHours?: number;
    clearSnoozes?: boolean;
    markBriefingSeen?: boolean;
  }): Promise<UserWizardState> {
    if (isDemo()) return demoUpdateWizardState(patch);
    const data = await callServer<{ state: UserWizardState }>({
      action: "wizard.state_update",
      ...patch,
    });
    return data.state;
  },
};
