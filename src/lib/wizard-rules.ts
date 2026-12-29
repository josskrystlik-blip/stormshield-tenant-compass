import type {
  ApiMode,
  ConsoleKey,
  ConsoleOrg,
  ConsoleSiemDestination,
  OrgKind,
  OrgRole,
  UserWizardState,
} from "./console-types.ts";
import { monthRangeUtc, quotaState } from "./quota-rules.ts";
import { rotationState } from "./security-rules.ts";
import { expiryState, SILENCE_HOURS } from "./tenant-lifecycle.ts";

export type WizardAlertCategory =
  "expiry" | "quota" | "key_rotation" | "siem" | "logs_silence" | "kmaas_config";

export type WizardAlertSeverity = "critical" | "warning" | "info";

export interface WizardDecisionItem {
  id: string;
  category: WizardAlertCategory;
  severity: WizardAlertSeverity;
  orgId: string;
  orgName: string;
  orgKind: OrgKind;
  partnerId: string | null;
  partnerName: string | null;
  canManage: boolean;
  isAdmin: boolean;
  snoozedUntil: string | null;
  meta: {
    daysLeft?: number | null;
    expiresAt?: string | null;
    phase?: "soon" | "expired";
    usedOps?: number;
    limitOps?: number | null;
    percent?: number | null;
    quotaLevel?: "warning" | "exceeded";
    keyId?: string;
    keyName?: string;
    module?: string;
    algorithm?: string;
    rotationDays?: number | null;
    siemId?: string;
    siemName?: string;
    lastStatus?: string | null;
    lastLogAt?: string | null;
    apiMode?: ApiMode;
    sepTenantId?: string | null;
    reason?: "server_unconfigured" | "live_missing_tenant_id";
  };
}

export interface WizardBriefingSummary {
  totalAlerts: number;
  activeCount: number;
  snoozedCount: number;
  criticalCount: number;
  warningCount: number;
  infoCount: number;
  impactedCustomersCount: number;
  impactedPartnersCount: number;
}

export interface WizardBriefingResult {
  state: UserWizardState;
  allItems: WizardDecisionItem[];
  activeItems: WizardDecisionItem[];
  summary: WizardBriefingSummary;
}

export function defaultWizardState(): UserWizardState {
  return {
    onboardingCompletedAt: null,
    onboardingStep: 0,
    dismissedAlerts: {},
    lastBriefingSeenAt: null,
  };
}

export function normalizeWizardState(
  raw: Partial<UserWizardState> | null | undefined,
): UserWizardState {
  const base = defaultWizardState();
  if (!raw || typeof raw !== "object") return base;

  const step =
    typeof raw.onboardingStep === "number" && Number.isFinite(raw.onboardingStep)
      ? Math.max(0, Math.min(2, Math.floor(raw.onboardingStep)))
      : 0;

  const dismissedAlerts: Record<string, string> = {};
  if (raw.dismissedAlerts && typeof raw.dismissedAlerts === "object") {
    for (const [k, v] of Object.entries(raw.dismissedAlerts)) {
      if (typeof k === "string" && typeof v === "string" && k.length > 0 && k.length <= 240) {
        dismissedAlerts[k] = v;
      }
    }
  }

  return {
    onboardingCompletedAt:
      typeof raw.onboardingCompletedAt === "string" ? raw.onboardingCompletedAt : null,
    onboardingStep: step,
    dismissedAlerts,
    lastBriefingSeenAt: typeof raw.lastBriefingSeenAt === "string" ? raw.lastBriefingSeenAt : null,
  };
}

export function isAlertSnoozed(state: UserWizardState, alertId: string, now = Date.now()): boolean {
  const until = state.dismissedAlerts[alertId];
  if (!until) return false;
  const ts = Date.parse(until);
  return Number.isFinite(ts) && ts > now;
}

function getEffectiveRolesByOrg(
  orgs: ConsoleOrg[],
  memberships: { org_id: string; role: OrgRole }[],
): {
  rolesByOrg: Map<string, Set<OrgRole>>;
  isPlatformAdmin: boolean;
} {
  const byId = new Map(orgs.map((o) => [o.id, o]));
  const directRoles = new Map<string, OrgRole[]>();
  for (const m of memberships) {
    const arr = directRoles.get(m.org_id) ?? [];
    arr.push(m.role);
    directRoles.set(m.org_id, arr);
  }

  const isPlatformAdmin = orgs.some(
    (o) => o.kind === "platform" && (directRoles.get(o.id) ?? []).includes("admin"),
  );

  const rolesByOrg = new Map<string, Set<OrgRole>>();
  for (const org of orgs) {
    const inherited = new Set<OrgRole>();
    for (
      let cur: ConsoleOrg | undefined = org, guard = 0;
      cur && guard < 20;
      cur = cur.parent_id ? byId.get(cur.parent_id) : undefined, guard++
    ) {
      for (const r of directRoles.get(cur.id) ?? []) inherited.add(r);
    }
    rolesByOrg.set(org.id, inherited);
  }
  return { rolesByOrg, isPlatformAdmin };
}

const SEVERITY_RANK: Record<WizardAlertSeverity, number> = {
  critical: 0,
  warning: 1,
  info: 2,
};

const CATEGORY_RANK: Record<WizardAlertCategory, number> = {
  expiry: 0,
  quota: 1,
  siem: 2,
  key_rotation: 3,
  logs_silence: 4,
  kmaas_config: 5,
};

export function computeWizardBriefing(params: {
  orgs: ConsoleOrg[];
  memberships: { org_id: string; role: OrgRole }[];
  monthlyOpsByOrg: Record<string, number>;
  keys: ConsoleKey[];
  siem: ConsoleSiemDestination[];
  lastLogByOrg: Record<string, string | null>;
  kmaasConfigured: boolean;
  isDemoMode?: boolean;
  wizardState: Partial<UserWizardState> | null | undefined;
  now?: number;
}): WizardBriefingResult {
  const now = params.now ?? Date.now();
  const state = normalizeWizardState(params.wizardState);
  const byId = new Map(params.orgs.map((o) => [o.id, o]));
  const { rolesByOrg, isPlatformAdmin } = getEffectiveRolesByOrg(params.orgs, params.memberships);
  const monthKey = monthRangeUtc(now).key;

  const items: WizardDecisionItem[] = [];

  const getAccess = (orgId: string) => {
    const r = rolesByOrg.get(orgId) ?? new Set<OrgRole>();
    return {
      isAdmin: r.has("admin"),
      canManage: r.has("admin") || r.has("operator"),
    };
  };

  const getPartnerContext = (
    org: ConsoleOrg,
  ): { partnerId: string | null; partnerName: string | null } => {
    if (org.kind === "partner") return { partnerId: org.id, partnerName: org.name };
    if (!org.parent_id) return { partnerId: null, partnerName: null };
    const parent = byId.get(org.parent_id);
    if (!parent) return { partnerId: null, partnerName: null };
    if (parent.kind === "partner") return { partnerId: parent.id, partnerName: parent.name };
    return { partnerId: null, partnerName: parent.name };
  };

  const customers = params.orgs.filter((o) => o.kind === "customer" && !o.is_demo);

  for (const org of customers) {
    const roles = rolesByOrg.get(org.id);
    if (!roles || roles.size === 0) continue;

    const { isAdmin, canManage } = getAccess(org.id);
    const { partnerId, partnerName } = getPartnerContext(org);

    // 1. Test tenant expiry / suspension
    const exp = expiryState(org, now);
    if (exp.phase === "expired" || exp.phase === "soon") {
      const id = `expiry:${org.id}:${exp.phase}:${org.expires_at ?? "none"}`;
      items.push({
        id,
        category: "expiry",
        severity: exp.phase === "expired" ? "critical" : "warning",
        orgId: org.id,
        orgName: org.name,
        orgKind: org.kind,
        partnerId,
        partnerName,
        canManage,
        isAdmin,
        snoozedUntil: isAlertSnoozed(state, id, now) ? (state.dismissedAlerts[id] ?? null) : null,
        meta: {
          phase: exp.phase,
          daysLeft: exp.daysLeft,
          expiresAt: org.expires_at,
        },
      });
    }

    // 2. Monthly quota warning (>= 80%) or exceeded (>= 100%)
    const usedOps = params.monthlyOpsByOrg[org.id] ?? 0;
    const quota = quotaState(usedOps, org.monthly_quota_ops);
    if (quota.level === "exceeded" || quota.level === "warning") {
      const id = `quota:${org.id}:${quota.level}:${monthKey}`;
      items.push({
        id,
        category: "quota",
        severity: quota.level === "exceeded" ? "critical" : "warning",
        orgId: org.id,
        orgName: org.name,
        orgKind: org.kind,
        partnerId,
        partnerName,
        canManage,
        isAdmin,
        snoozedUntil: isAlertSnoozed(state, id, now) ? (state.dismissedAlerts[id] ?? null) : null,
        meta: {
          usedOps: quota.used,
          limitOps: quota.limit,
          percent: quota.percent,
          quotaLevel: quota.level,
        },
      });
    }

    // 3. Log intake silence (> 24h after having received logs)
    const lastLog = params.lastLogByOrg[org.id] ?? null;
    if (org.status === "active" && lastLog && now - Date.parse(lastLog) > SILENCE_HOURS * 3600000) {
      const id = `logs_silence:${org.id}:${lastLog}`;
      items.push({
        id,
        category: "logs_silence",
        severity: "warning",
        orgId: org.id,
        orgName: org.name,
        orgKind: org.kind,
        partnerId,
        partnerName,
        canManage,
        isAdmin,
        snoozedUntil: isAlertSnoozed(state, id, now) ? (state.dismissedAlerts[id] ?? null) : null,
        meta: {
          lastLogAt: lastLog,
        },
      });
    }

    // 4. Live mode selected without provisioned sep_tenant_id
    if (org.api_mode === "live" && !org.sep_tenant_id) {
      const id = `kmaas_config:live_missing_tenant:${org.id}`;
      items.push({
        id,
        category: "kmaas_config",
        severity: "warning",
        orgId: org.id,
        orgName: org.name,
        orgKind: org.kind,
        partnerId,
        partnerName,
        canManage,
        isAdmin,
        snoozedUntil: isAlertSnoozed(state, id, now) ? (state.dismissedAlerts[id] ?? null) : null,
        meta: {
          apiMode: org.api_mode,
          sepTenantId: org.sep_tenant_id,
          reason: "live_missing_tenant_id",
        },
      });
    }
  }

  const orgById = new Map(customers.map((c) => [c.id, c]));

  // 5. Cryptographic keys due for rotation
  for (const key of params.keys) {
    const org = orgById.get(key.org_id);
    if (!org) continue;
    const roles = rolesByOrg.get(org.id);
    if (!roles || roles.size === 0) continue;
    const rot = rotationState(key, now);
    if (!rot.due) continue;

    const { isAdmin, canManage } = getAccess(org.id);
    const { partnerId, partnerName } = getPartnerContext(org);
    const id = `key_rotation:${key.id}:${key.version_count}`;
    items.push({
      id,
      category: "key_rotation",
      severity: "warning",
      orgId: org.id,
      orgName: org.name,
      orgKind: org.kind,
      partnerId,
      partnerName,
      canManage,
      isAdmin,
      snoozedUntil: isAlertSnoozed(state, id, now) ? (state.dismissedAlerts[id] ?? null) : null,
      meta: {
        keyId: key.id,
        keyName: key.display_name,
        module: key.module,
        algorithm: key.algorithm,
        rotationDays: key.rotation_days,
      },
    });
  }

  // 6. SIEM destination failures
  for (const dest of params.siem) {
    if (!dest.enabled || !dest.last_status || dest.last_status === "ok") continue;
    const org = orgById.get(dest.org_id);
    if (!org) continue;
    const roles = rolesByOrg.get(org.id);
    if (!roles || roles.size === 0) continue;

    const { isAdmin, canManage } = getAccess(org.id);
    const { partnerId, partnerName } = getPartnerContext(org);
    const id = `siem:${dest.id}:${dest.last_status}:${dest.last_sent_at ?? "none"}`;
    items.push({
      id,
      category: "siem",
      severity: "critical",
      orgId: org.id,
      orgName: org.name,
      orgKind: org.kind,
      partnerId,
      partnerName,
      canManage,
      isAdmin,
      snoozedUntil: isAlertSnoozed(state, id, now) ? (state.dismissedAlerts[id] ?? null) : null,
      meta: {
        siemId: dest.id,
        siemName: dest.name,
        lastStatus: dest.last_status,
      },
    });
  }

  // 7. Global KMaaS server env not configured (platform admin in non-demo mode)
  const platformOrg = params.orgs.find((o) => o.kind === "platform");
  if (isPlatformAdmin && !params.kmaasConfigured && !params.isDemoMode && platformOrg) {
    const id = "kmaas_config:server_unconfigured";
    items.push({
      id,
      category: "kmaas_config",
      severity: "info",
      orgId: platformOrg.id,
      orgName: platformOrg.name,
      orgKind: platformOrg.kind,
      partnerId: null,
      partnerName: null,
      canManage: true,
      isAdmin: true,
      snoozedUntil: isAlertSnoozed(state, id, now) ? (state.dismissedAlerts[id] ?? null) : null,
      meta: {
        reason: "server_unconfigured",
      },
    });
  }

  items.sort((a, b) => {
    const sevDiff = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    if (sevDiff !== 0) return sevDiff;
    const catDiff = CATEGORY_RANK[a.category] - CATEGORY_RANK[b.category];
    if (catDiff !== 0) return catDiff;
    return a.orgName.localeCompare(b.orgName);
  });

  const activeItems = items.filter((item) => item.snoozedUntil == null);
  const impactedCustomerIds = new Set(
    activeItems.filter((i) => i.orgKind === "customer").map((i) => i.orgId),
  );
  const impactedPartnerIds = new Set(
    activeItems.map((i) => i.partnerId).filter((p): p is string => Boolean(p)),
  );

  return {
    state,
    allItems: items,
    activeItems,
    summary: {
      totalAlerts: items.length,
      activeCount: activeItems.length,
      snoozedCount: items.length - activeItems.length,
      criticalCount: activeItems.filter((i) => i.severity === "critical").length,
      warningCount: activeItems.filter((i) => i.severity === "warning").length,
      infoCount: activeItems.filter((i) => i.severity === "info").length,
      impactedCustomersCount: impactedCustomerIds.size,
      impactedPartnersCount: impactedPartnerIds.size,
    },
  };
}
