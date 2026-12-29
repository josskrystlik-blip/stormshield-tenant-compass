import type {
  ApiMode,
  ConsoleAuditRow,
  ConsoleInvitation,
  ConsoleKey,
  ConsoleMembership,
  ConsoleModuleConfig,
  ConsoleOrg,
  ConsoleSiemDestination,
  ConsoleSsoConnection,
  ConsoleSsoMapping,
  ConsoleUser,
  OrgKind,
  OrgRole,
  UserWizardState,
} from "./console-types.ts";
import type { UsageCounter } from "./log-statistics.ts";
import { monthRangeUtc } from "./quota-rules.ts";
import { extendedExpiry } from "./tenant-lifecycle.ts";
import {
  computeWizardBriefing,
  defaultWizardState,
  normalizeWizardState,
  type WizardBriefingResult,
} from "./wizard-rules.ts";

export interface DemoState {
  user: ConsoleUser;
  orgs: ConsoleOrg[];
  memberships: ConsoleMembership[];
  invitations: ConsoleInvitation[];
  keys: ConsoleKey[];
  configs: ConsoleModuleConfig[];
  usage: UsageCounter[];
  siem: ConsoleSiemDestination[];
  audit: ConsoleAuditRow[];
  ssoConnections: ConsoleSsoConnection[];
  ssoMappings: ConsoleSsoMapping[];
  ingestTokens: Record<string, string>;
  wizardState: UserWizardState;
}

const DAY = 86400000;
const HOUR = 3600000;

function randId(): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `demo-${Math.random().toString(36).slice(2)}-${Date.now()}`;
}

function buildUsageCounters(
  orgId: string,
  dailyOpsTarget: number,
  module: string,
  operation: string,
  failureRate: number,
  nowMs: number,
): UsageCounter[] {
  const rows: UsageCounter[] = [];
  const d = new Date(nowMs);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth();
  const dayOfMonth = d.getUTCDate();

  // Spread across last 30 days, concentrating enough in current UTC month to hit realistic quota levels
  const days = Math.max(dayOfMonth, 1);
  const perDay = Math.max(1, Math.floor(dailyOpsTarget / days));
  let remaining = dailyOpsTarget;

  for (let i = 0; i < days; i++) {
    const dayDate = new Date(Date.UTC(year, month, i + 1, 10, 0, 0, 0));
    if (dayDate.getTime() > nowMs) continue;
    const isLast = i === days - 1;
    const dayOps = isLast
      ? Math.max(0, remaining)
      : Math.min(remaining, Math.max(1, Math.round(perDay * (0.8 + ((i * 7) % 5) * 0.1))));
    remaining = Math.max(0, remaining - dayOps);
    if (dayOps === 0) continue;
    const fails = Math.round(dayOps * failureRate);
    const oks = Math.max(0, dayOps - fails);
    const bucket = dayDate.toISOString();
    rows.push({
      org_id: orgId,
      bucket,
      module,
      operation,
      outcome: "success",
      metric: "operations",
      count: oks,
      last_received_at: bucket,
    });
    if (fails > 0) {
      rows.push({
        org_id: orgId,
        bucket,
        module,
        operation,
        outcome: "failure",
        metric: "operations",
        count: fails,
        last_received_at: bucket,
      });
    }
    rows.push({
      org_id: orgId,
      bucket,
      module: "http",
      operation: "ingest",
      outcome: "success",
      metric: "logs",
      count: Math.round(dayOps * 1.4),
      last_received_at: bucket,
    });
  }
  return rows;
}

function buildGeoCounters(
  orgId: string,
  module: string,
  origins: { country: string; count: number; failureRate: number; daysAgo: number }[],
  nowMs: number,
): UsageCounter[] {
  const rows: UsageCounter[] = [];
  for (const o of origins) {
    const bucket = new Date(nowMs - o.daysAgo * DAY - 2 * HOUR).toISOString();
    const failures = Math.round(o.count * o.failureRate);
    const successes = Math.max(0, o.count - failures);
    rows.push({
      org_id: orgId,
      bucket,
      module: o.country.toLowerCase(),
      operation: module,
      outcome: "success",
      metric: "geo",
      count: successes,
      last_received_at: bucket,
    });
    if (failures > 0) {
      rows.push({
        org_id: orgId,
        bucket,
        module: o.country.toLowerCase(),
        operation: module,
        outcome: "failure",
        metric: "geo",
        count: failures,
        last_received_at: bucket,
      });
    }
  }
  return rows;
}

export function createInitialDemoState(): DemoState {
  const now = Date.now();
  const iso = (ms: number) => new Date(ms).toISOString();

  const platformId = "00000000-0000-4000-8000-000000000001";
  const partnerA = "00000000-0000-4000-8000-000000000010";
  const partnerB = "00000000-0000-4000-8000-000000000020";
  const partnerC = "00000000-0000-4000-8000-000000000030";

  const custA1 = "00000000-0000-4000-8000-000000000101"; // Over 100% quota (112%)
  const custA2 = "00000000-0000-4000-8000-000000000102"; // Healthy (42%)
  const custA3 = "00000000-0000-4000-8000-000000000103"; // Test expiring in 4 days
  const custB1 = "00000000-0000-4000-8000-000000000201"; // Warning 80%+ (86%)
  const custB2 = "00000000-0000-4000-8000-000000000202"; // Healthy (28%)
  const custC1 = "00000000-0000-4000-8000-000000000301"; // Demo tenant

  const user: ConsoleUser = {
    uid: "demo-platform-admin",
    email: "admin@stormshield-demo.local",
    displayName: "Platform Admin (Demo)",
  };

  const orgs: ConsoleOrg[] = [
    {
      id: platformId,
      name: "Stormshield Platform",
      kind: "platform",
      parent_id: null,
      is_demo: false,
      is_test: false,
      expires_at: null,
      status: "active",
      sep_tenant_id: null,
      api_mode: "mock",
      mfa_required: false,
      contact_email: "platform@stormshield-demo.local",
      monthly_quota_ops: null,
      created_at: iso(now - 180 * DAY),
    },
    {
      id: partnerA,
      name: "CyberShield Europe",
      kind: "partner",
      parent_id: platformId,
      is_demo: false,
      is_test: false,
      expires_at: null,
      status: "active",
      sep_tenant_id: null,
      api_mode: "mock",
      mfa_required: false,
      contact_email: "ops@cybershield-eu.example",
      monthly_quota_ops: null,
      created_at: iso(now - 120 * DAY),
    },
    {
      id: partnerB,
      name: "SecOps Nord",
      kind: "partner",
      parent_id: platformId,
      is_demo: false,
      is_test: false,
      expires_at: null,
      status: "active",
      sep_tenant_id: null,
      api_mode: "mock",
      mfa_required: false,
      contact_email: "admin@secops-nord.example",
      monthly_quota_ops: null,
      created_at: iso(now - 95 * DAY),
    },
    {
      id: partnerC,
      name: "Sandbox Partners",
      kind: "partner",
      parent_id: platformId,
      is_demo: true,
      is_test: false,
      expires_at: null,
      status: "active",
      sep_tenant_id: null,
      api_mode: "mock",
      mfa_required: false,
      contact_email: "demo@stormshield-demo.local",
      monthly_quota_ops: null,
      created_at: iso(now - 60 * DAY),
    },
    {
      id: custA1,
      name: "Banque Alpine SA",
      kind: "customer",
      parent_id: partnerA,
      is_demo: false,
      is_test: false,
      expires_at: null,
      status: "active",
      sep_tenant_id: "sep-alpine-01",
      api_mode: "mock",
      mfa_required: true,
      contact_email: "sec@banque-alpine.example",
      monthly_quota_ops: 50000,
      created_at: iso(now - 100 * DAY),
    },
    {
      id: custA2,
      name: "AéroTech Lyon",
      kind: "customer",
      parent_id: partnerA,
      is_demo: false,
      is_test: false,
      expires_at: null,
      status: "active",
      sep_tenant_id: "sep-aerotech-02",
      api_mode: "mock",
      mfa_required: false,
      contact_email: "it@aerotech-lyon.example",
      monthly_quota_ops: 80000,
      created_at: iso(now - 80 * DAY),
    },
    {
      id: custA3,
      name: "POC Santé Médipôle",
      kind: "customer",
      parent_id: partnerA,
      is_demo: false,
      is_test: true,
      expires_at: iso(now + 4 * DAY),
      status: "active",
      sep_tenant_id: "sep-poc-medipole",
      api_mode: "mock",
      mfa_required: false,
      contact_email: "poc@medipole.example",
      monthly_quota_ops: 10000,
      created_at: iso(now - 26 * DAY),
    },
    {
      id: custB1,
      name: "Nordic Energy Grid",
      kind: "customer",
      parent_id: partnerB,
      is_demo: false,
      is_test: false,
      expires_at: null,
      status: "active",
      sep_tenant_id: "sep-nordic-01",
      api_mode: "mock",
      mfa_required: true,
      contact_email: "soc@nordic-energy.example",
      monthly_quota_ops: 40000,
      created_at: iso(now - 70 * DAY),
    },
    {
      id: custB2,
      name: "Port Maritime Lille",
      kind: "customer",
      parent_id: partnerB,
      is_demo: false,
      is_test: false,
      expires_at: null,
      status: "active",
      sep_tenant_id: "sep-port-lille",
      api_mode: "mock",
      mfa_required: false,
      contact_email: "infra@port-lille.example",
      monthly_quota_ops: 30000,
      created_at: iso(now - 45 * DAY),
    },
    {
      id: custC1,
      name: "Tenant Démo SEP",
      kind: "customer",
      parent_id: partnerC,
      is_demo: true,
      is_test: false,
      expires_at: null,
      status: "active",
      sep_tenant_id: "sep-demo-tenant",
      api_mode: "mock",
      mfa_required: false,
      contact_email: "demo@stormshield-demo.local",
      monthly_quota_ops: 25000,
      created_at: iso(now - 60 * DAY),
    },
  ];

  const memberships: ConsoleMembership[] = [
    {
      id: randId(),
      org_id: platformId,
      user_id: user.uid,
      email: user.email,
      role: "admin",
      source: "manual",
    },
    {
      id: randId(),
      org_id: partnerA,
      user_id: "u-partner-a",
      email: "ops@cybershield-eu.example",
      role: "admin",
      source: "sso",
    },
    {
      id: randId(),
      org_id: partnerB,
      user_id: "u-partner-b",
      email: "admin@secops-nord.example",
      role: "operator",
      source: "manual",
    },
  ];

  const keys: ConsoleKey[] = [
    {
      id: randId(),
      org_id: custA1,
      module: "kas",
      display_name: "kas-prod-eu-west",
      algorithm: "AES-256-GCM",
      status: "active",
      version_count: 4,
      rotation_days: 90,
      rotated_at: iso(now - 95 * DAY), // overdue rotation!
      created_at: iso(now - 100 * DAY),
      updated_at: iso(now - 95 * DAY),
    },
    {
      id: randId(),
      org_id: custA1,
      module: "dke",
      display_name: "dke-m365-main",
      algorithm: "RSA-4096",
      status: "active",
      version_count: 2,
      rotation_days: 180,
      rotated_at: iso(now - 40 * DAY),
      created_at: iso(now - 90 * DAY),
      updated_at: iso(now - 40 * DAY),
    },
    {
      id: randId(),
      org_id: custA2,
      module: "crypto",
      display_name: "crypto-vault-01",
      algorithm: "EC-P384",
      status: "active",
      version_count: 1,
      rotation_days: 90,
      rotated_at: iso(now - 20 * DAY),
      created_at: iso(now - 20 * DAY),
      updated_at: iso(now - 20 * DAY),
    },
    {
      id: randId(),
      org_id: custB1,
      module: "kas",
      display_name: "kas-grid-core",
      algorithm: "AES-256-GCM",
      status: "active",
      version_count: 3,
      rotation_days: 90,
      rotated_at: iso(now - 30 * DAY),
      created_at: iso(now - 70 * DAY),
      updated_at: iso(now - 30 * DAY),
    },
    {
      id: randId(),
      org_id: custC1,
      module: "kas",
      display_name: "kas-demo-key",
      algorithm: "AES-256-GCM",
      status: "active",
      version_count: 1,
      rotation_days: 90,
      rotated_at: null,
      created_at: iso(now - 15 * DAY),
      updated_at: iso(now - 15 * DAY),
    },
  ];

  const configs: ConsoleModuleConfig[] = [
    { org_id: custA1, module: "kas", config: { enabled: true, region: "eu-west-1" } },
    { org_id: custA1, module: "dke", config: { enabled: true, tenant: "banque-alpine" } },
    { org_id: custA1, module: "logs", config: { enabled: true, format: "kmaas-v2" } },
    { org_id: custB1, module: "kas", config: { enabled: true, region: "eu-north-1" } },
    { org_id: custB1, module: "logs", config: { enabled: true, format: "kmaas-v2" } },
  ];

  const usage: UsageCounter[] = [
    ...buildUsageCounters(custA1, 56200, "kas", "unwrap", 0.015, now), // 112% of 50k -> EXCEEDED
    ...buildUsageCounters(custA2, 33600, "crypto", "encrypt", 0.008, now), // 42% of 80k -> OK
    ...buildUsageCounters(custA3, 4200, "kas", "wrap", 0.02, now), // 42% of 10k -> OK
    ...buildUsageCounters(custB1, 34400, "kas", "unwrap", 0.03, now), // 86% of 40k -> WARNING
    ...buildUsageCounters(custB2, 8400, "dke", "decrypt", 0.01, now), // 28% of 30k -> OK
    ...buildUsageCounters(custC1, 11250, "kas", "wrap", 0.005, now), // 45% of 25k -> OK
    ...buildGeoCounters(
      custA1,
      "kas",
      [
        { country: "FR", count: 21400, failureRate: 0.01, daysAgo: 0 },
        { country: "CH", count: 10800, failureRate: 0.015, daysAgo: 0 },
        { country: "DE", count: 8200, failureRate: 0.02, daysAgo: 1 },
        { country: "US", count: 6400, failureRate: 0.04, daysAgo: 0 },
        { country: "GB", count: 4100, failureRate: 0.018, daysAgo: 2 },
        { country: "SG", count: 2100, failureRate: 0.06, daysAgo: 3 },
        { country: "RU", count: 420, failureRate: 0.72, daysAgo: 0 },
        { country: "CN", count: 310, failureRate: 0.31, daysAgo: 2 },
      ],
      now,
    ),
    ...buildGeoCounters(
      custA2,
      "crypto",
      [
        { country: "FR", count: 16200, failureRate: 0.008, daysAgo: 0 },
        { country: "BE", count: 5900, failureRate: 0.01, daysAgo: 1 },
        { country: "ES", count: 4300, failureRate: 0.012, daysAgo: 4 },
        { country: "IT", count: 3100, failureRate: 0.02, daysAgo: 5 },
        { country: "CA", count: 2400, failureRate: 0.015, daysAgo: 1 },
        { country: "JP", count: 1700, failureRate: 0.025, daysAgo: 6 },
      ],
      now,
    ),
    ...buildGeoCounters(
      custA3,
      "kas",
      [
        { country: "FR", count: 2900, failureRate: 0.02, daysAgo: 0 },
        { country: "MA", count: 820, failureRate: 0.03, daysAgo: 2 },
        { country: "NL", count: 480, failureRate: 0.01, daysAgo: 4 },
      ],
      now,
    ),
    ...buildGeoCounters(
      custB1,
      "kas",
      [
        { country: "NO", count: 12800, failureRate: 0.018, daysAgo: 0 },
        { country: "SE", count: 9400, failureRate: 0.022, daysAgo: 0 },
        { country: "FI", count: 5200, failureRate: 0.015, daysAgo: 1 },
        { country: "DK", count: 3900, failureRate: 0.02, daysAgo: 3 },
        { country: "US", count: 2100, failureRate: 0.075, daysAgo: 1 },
        { country: "BR", count: 1000, failureRate: 0.19, daysAgo: 5 },
      ],
      now,
    ),
    ...buildGeoCounters(
      custB2,
      "dke",
      [
        { country: "FR", count: 4900, failureRate: 0.01, daysAgo: 0 },
        { country: "PL", count: 1850, failureRate: 0.02, daysAgo: 2 },
        { country: "AE", count: 920, failureRate: 0.03, daysAgo: 4 },
        { country: "ZA", count: 730, failureRate: 0.08, daysAgo: 10 },
      ],
      now,
    ),
    ...buildGeoCounters(
      custC1,
      "kas",
      [
        { country: "FR", count: 5200, failureRate: 0.005, daysAgo: 0 },
        { country: "AU", count: 1450, failureRate: 0.02, daysAgo: 2 },
        { country: "IN", count: 2100, failureRate: 0.06, daysAgo: 3 },
        { country: "US", count: 2500, failureRate: 0.015, daysAgo: 1 },
      ],
      now,
    ),
  ];

  const siem: ConsoleSiemDestination[] = [
    {
      id: randId(),
      org_id: custA1,
      name: "Splunk SOC Alpine",
      kind: "splunk_hec",
      endpoint: "https://splunk.banque-alpine.example/services/collector",
      format: "json",
      enabled: true,
      last_status: "ok",
      last_sent_at: iso(now - 2 * HOUR),
      created_at: iso(now - 60 * DAY),
    },
    {
      id: randId(),
      org_id: custB1,
      name: "Sentinel Grid SOC",
      kind: "sentinel",
      endpoint: "https://sentinel.nordic-energy.example/api/logs",
      format: "cef",
      enabled: true,
      last_status: "HTTP 503",
      last_sent_at: iso(now - 3 * HOUR),
      created_at: iso(now - 40 * DAY),
    },
  ];

  const audit: ConsoleAuditRow[] = [
    {
      id: randId(),
      org_id: custA1,
      actor_id: user.uid,
      actor_email: user.email,
      action: "quota.alert_exceeded",
      details: { used: 56200, limit: 50000, percent: 112 },
      created_at: iso(now - 4 * HOUR),
    },
    {
      id: randId(),
      org_id: custB1,
      actor_id: user.uid,
      actor_email: user.email,
      action: "quota.alert_warning",
      details: { used: 34400, limit: 40000, percent: 86 },
      created_at: iso(now - 10 * HOUR),
    },
    {
      id: randId(),
      org_id: custA1,
      actor_id: user.uid,
      actor_email: user.email,
      action: "key.rotate",
      details: { key: "kas-prod-eu-west", version: 4 },
      created_at: iso(now - 2 * DAY),
    },
    {
      id: randId(),
      org_id: partnerA,
      actor_id: user.uid,
      actor_email: user.email,
      action: "org.create",
      details: { name: "POC Santé Médipôle", kind: "customer", is_test: true },
      created_at: iso(now - 26 * DAY),
    },
  ];

  const ssoConnId = randId();
  const ssoConnections: ConsoleSsoConnection[] = [
    {
      id: ssoConnId,
      org_id: partnerA,
      provider: "microsoft",
      email_domain: "cybershield-eu.example",
      enabled: true,
      created_at: iso(now - 60 * DAY),
    },
  ];
  const ssoMappings: ConsoleSsoMapping[] = [
    {
      id: randId(),
      connection_id: ssoConnId,
      group_name: "SEP-Admins",
      target_org_id: partnerA,
      role: "admin",
    },
  ];

  return {
    user,
    orgs,
    memberships,
    invitations: [],
    keys,
    configs,
    usage,
    siem,
    audit,
    ssoConnections,
    ssoMappings,
    ingestTokens: {
      [custA1]: "demo-ingest-alpine-9f2a1c4b",
      [custA2]: "demo-ingest-aerotech-3b8d2e7a",
      [custA3]: "demo-ingest-poc-medipole-6a1f",
      [custB1]: "demo-ingest-nordic-5c4e9b2d",
      [custB2]: "demo-ingest-port-lille-8d1a",
      [custC1]: "demo-ingest-demo-tenant-0001",
    },
    wizardState: defaultWizardState(),
  };
}

let _demoState: DemoState | null = null;
const _listeners = new Set<() => void>();

export function getDemoState(): DemoState {
  if (!_demoState) _demoState = createInitialDemoState();
  return _demoState;
}

export function resetDemoState(): DemoState {
  _demoState = createInitialDemoState();
  emitDemoChange();
  return _demoState;
}

export function subscribeDemo(listener: () => void): () => void {
  _listeners.add(listener);
  return () => _listeners.delete(listener);
}

function emitDemoChange() {
  for (const l of _listeners) l();
}

function addDemoAudit(orgId: string, action: string, details: unknown) {
  const s = getDemoState();
  s.audit.unshift({
    id: randId(),
    org_id: orgId,
    actor_id: s.user.uid,
    actor_email: s.user.email,
    action,
    details,
    created_at: new Date().toISOString(),
  });
}

export function demoCreateOrg(input: {
  parentId: string;
  name: string;
  kind: Exclude<OrgKind, "platform">;
  adminEmail: string;
  isTest: boolean;
  expiresDays?: number;
  apiMode: ApiMode;
  monthlyQuotaOps?: number | null;
}) {
  const s = getDemoState();
  const id = randId();
  const org: ConsoleOrg = {
    id,
    name: input.name.trim(),
    kind: input.kind,
    parent_id: input.parentId,
    is_demo: false,
    is_test: input.isTest,
    expires_at: input.isTest
      ? new Date(Date.now() + (input.expiresDays ?? 30) * DAY).toISOString()
      : null,
    status: "active",
    sep_tenant_id: input.kind === "customer" ? `sep-${id.slice(0, 8)}` : null,
    api_mode: input.apiMode,
    mfa_required: false,
    contact_email: input.adminEmail,
    monthly_quota_ops: input.kind === "customer" ? (input.monthlyQuotaOps ?? null) : null,
    created_at: new Date().toISOString(),
  };
  s.orgs.push(org);
  s.invitations.push({
    id: randId(),
    org_id: id,
    email: input.adminEmail.trim().toLowerCase(),
    role: "admin",
    accepted_at: null,
    created_at: new Date().toISOString(),
  });
  if (input.kind === "customer") {
    s.ingestTokens[id] = `demo-ingest-${id.slice(0, 12)}`;
    for (const m of ["kas", "dke", "logs"]) {
      s.configs.push({ org_id: id, module: m, config: { enabled: true } });
    }
  }
  addDemoAudit(id, "org.create", {
    name: org.name,
    kind: org.kind,
    is_test: org.is_test,
    monthly_quota_ops: org.monthly_quota_ops,
  });
  emitDemoChange();
  return org;
}

export function demoUpdateOrgQuota(orgId: string, monthlyQuotaOps: number | null) {
  const s = getDemoState();
  const org = s.orgs.find((o) => o.id === orgId);
  if (!org) throw new Error("Not found");
  org.monthly_quota_ops = monthlyQuotaOps;
  addDemoAudit(orgId, "org.quota_update", { monthly_quota_ops: monthlyQuotaOps });
  emitDemoChange();
  return org;
}

export function demoUpdateOrgApiMode(orgId: string, apiMode: ApiMode) {
  const s = getDemoState();
  const org = s.orgs.find((o) => o.id === orgId && o.kind === "customer");
  if (!org) throw new Error("Not found");
  org.api_mode = apiMode;
  addDemoAudit(orgId, "org.api_mode", { api_mode: apiMode });
  emitDemoChange();
  return { ...org };
}

export function demoToggleMfa(orgId: string, mfaRequired: boolean) {
  const s = getDemoState();
  const org = s.orgs.find((o) => o.id === orgId);
  if (!org) throw new Error("Not found");
  org.mfa_required = mfaRequired;
  addDemoAudit(orgId, "org.mfa", { mfa_required: mfaRequired });
  emitDemoChange();
  return org;
}

export function demoManageTestTenant(orgId: string, action: "extend" | "convert" | "suspend") {
  const s = getDemoState();
  const org = s.orgs.find((o) => o.id === orgId);
  if (!org) throw new Error("Not found");
  if (action === "extend") {
    org.expires_at = extendedExpiry(org.expires_at);
    org.status = "active";
  } else if (action === "convert") {
    org.is_test = false;
    org.expires_at = null;
    org.status = "active";
  } else {
    org.status = "suspended";
  }
  addDemoAudit(orgId, `tenant.${action}`, { expires_at: org.expires_at, status: org.status });
  emitDemoChange();
  return org;
}

export function demoCreateKey(
  orgId: string,
  module: string,
  displayName: string,
  algorithm: string,
) {
  const s = getDemoState();
  const now = new Date().toISOString();
  const key: ConsoleKey = {
    id: randId(),
    org_id: orgId,
    module,
    display_name: displayName,
    algorithm,
    status: "active",
    version_count: 1,
    rotation_days: 90,
    rotated_at: null,
    created_at: now,
    updated_at: now,
  };
  s.keys.push(key);
  addDemoAudit(orgId, "key.create", { module, name: displayName, algorithm });
  emitDemoChange();
  return key;
}

export function demoUpdateKey(
  orgId: string,
  keyId: string,
  action: "rotate" | "enable" | "disable",
) {
  const s = getDemoState();
  const key = s.keys.find((k) => k.id === keyId && k.org_id === orgId);
  if (!key) throw new Error("Not found");
  const now = new Date().toISOString();
  if (action === "rotate") {
    key.version_count += 1;
    key.rotated_at = now;
  } else {
    key.status = action === "enable" ? "active" : "disabled";
  }
  key.updated_at = now;
  addDemoAudit(orgId, `key.${action}`, { key: key.display_name });
  emitDemoChange();
  return key;
}

export function demoSetKeyRotation(orgId: string, keyId: string, rotationDays: number | null) {
  const s = getDemoState();
  const key = s.keys.find((k) => k.id === keyId && k.org_id === orgId);
  if (!key) throw new Error("Not found");
  key.rotation_days = rotationDays;
  key.updated_at = new Date().toISOString();
  addDemoAudit(orgId, "key.rotation_schedule", {
    key: key.display_name,
    rotation_days: rotationDays,
  });
  emitDemoChange();
  return key;
}

export function demoSaveConfig(orgId: string, module: string, config: Record<string, unknown>) {
  const s = getDemoState();
  const existing = s.configs.find((c) => c.org_id === orgId && c.module === module);
  if (existing) existing.config = config;
  else s.configs.push({ org_id: orgId, module, config });
  addDemoAudit(orgId, "config.update", { module });
  emitDemoChange();
  return { ok: true };
}

export function demoSyncKeys(orgId: string) {
  const s = getDemoState();
  const keys = s.keys.filter((k) => k.org_id === orgId).map((k) => ({ ...k }));
  addDemoAudit(orgId, "keys.sync", { mode: "demo", total: keys.length });
  emitDemoChange();
  return { mode: "mock" as const, imported: 0, updated: 0, total: keys.length, keys };
}

export function demoKmaasHealth() {
  return {
    mode: "mock" as const,
    ok: true,
    payload: {
      status: "ok",
      service: "stormshield-kmaas",
      version: "4.6.0",
      mode: "demo",
    },
  };
}

export function demoKmaasStatus(orgId: string) {
  const org = getDemoState().orgs.find((o) => o.id === orgId);
  return {
    mode: "mock" as const,
    ok: true,
    payload: {
      service: "kacls",
      status: org?.status === "suspended" ? "suspended" : "operational",
      tenant_id: org?.sep_tenant_id ?? orgId,
      mode: "demo",
    },
  };
}

export function demoKmaasCerts(orgId: string) {
  const org = getDemoState().orgs.find((o) => o.id === orgId);
  return {
    mode: "mock" as const,
    payload: {
      tenant_id: org?.sep_tenant_id ?? orgId,
      note: "Demo certificate bundle (Google Workspace CSE).",
      keys: [
        {
          kty: "RSA",
          use: "sig",
          alg: "RS256",
          kid: `kacls-demo-${orgId.slice(0, 8)}`,
          n: "demo-modulus-placeholder",
          e: "AQAB",
        },
      ],
    },
  };
}

export function demoKmaasDkeKey(orgId: string, keyId: string) {
  const org = getDemoState().orgs.find((o) => o.id === orgId);
  const key = getDemoState().keys.find((k) => k.org_id === orgId && k.id === keyId);
  return {
    mode: "mock" as const,
    payload: {
      tenant_id: org?.sep_tenant_id ?? orgId,
      key_id: keyId,
      display_name: key?.display_name ?? keyId,
      kty: "RSA",
      alg: key?.algorithm ?? "RSA-OAEP-256",
      kid: `${keyId}:v${key?.version_count ?? 1}`,
      n: "demo-dke-public-modulus",
      e: "AQAB",
    },
  };
}

export function demoRotateIngestToken(orgId: string) {
  const s = getDemoState();
  const token = `demo-ingest-${randId().slice(0, 16)}`;
  s.ingestTokens[orgId] = token;
  addDemoAudit(orgId, "ingest_token.rotate", {});
  emitDemoChange();
  return token;
}

export function demoAddSiem(
  orgId: string,
  dest: { name: string; kind: string; endpoint: string; format: string },
) {
  const s = getDemoState();
  const row: ConsoleSiemDestination = {
    id: randId(),
    org_id: orgId,
    name: dest.name,
    kind: dest.kind,
    endpoint: dest.endpoint,
    format: dest.format,
    enabled: true,
    last_status: null,
    last_sent_at: null,
    created_at: new Date().toISOString(),
  };
  s.siem.push(row);
  addDemoAudit(orgId, "siem.create", { name: dest.name, kind: dest.kind });
  emitDemoChange();
  return row;
}

export function demoUpdateSiem(
  orgId: string,
  id: string,
  patch: { name?: string; kind?: string; endpoint?: string; format?: string; enabled?: boolean },
) {
  const s = getDemoState();
  const d = s.siem.find((x) => x.id === id && x.org_id === orgId);
  if (!d) throw new Error("Not found");
  if (patch.name !== undefined) d.name = patch.name.trim();
  if (patch.kind !== undefined) d.kind = patch.kind;
  if (patch.endpoint !== undefined) d.endpoint = patch.endpoint.trim();
  if (patch.format !== undefined) d.format = patch.format;
  if (patch.enabled !== undefined) d.enabled = patch.enabled;
  addDemoAudit(orgId, "siem.update", {
    id,
    ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
    ...(patch.name !== undefined ? { name: d.name } : {}),
  });
  emitDemoChange();
  return { ...d };
}

export function demoDeleteSiem(orgId: string, id: string) {
  const s = getDemoState();
  s.siem = s.siem.filter((d) => !(d.id === id && d.org_id === orgId));
  addDemoAudit(orgId, "siem.delete", { id });
  emitDemoChange();
  return { ok: true };
}

export function demoTestSiem(orgId: string, id: string) {
  const s = getDemoState();
  const d = s.siem.find((x) => x.id === id && x.org_id === orgId);
  if (!d) throw new Error("Not found");
  d.last_status = "ok";
  d.last_sent_at = new Date().toISOString();
  addDemoAudit(orgId, "siem.test", { name: d.name, status: "ok" });
  emitDemoChange();
  return { status: "ok" };
}

export function demoExportAuditToSiem(orgId: string, sinceDays: number | null) {
  const s = getDemoState();
  const dests = s.siem.filter((x) => x.org_id === orgId && x.enabled);
  const cutoff = sinceDays != null ? Date.now() - sinceDays * DAY : 0;
  const rows = s.audit.filter((a) => a.org_id === orgId && Date.parse(a.created_at) >= cutoff);
  const now = new Date().toISOString();
  const results = dests.map((d) => {
    d.last_status = "ok";
    d.last_sent_at = now;
    return { name: d.name, status: "ok" };
  });
  addDemoAudit(orgId, "audit.export_siem", { count: rows.length, destinations: dests.length });
  emitDemoChange();
  return { sent: rows.length, results };
}

export function demoInviteUser(orgId: string, email: string, role: OrgRole) {
  const s = getDemoState();
  s.invitations.push({
    id: randId(),
    org_id: orgId,
    email: email.trim().toLowerCase(),
    role,
    accepted_at: null,
    created_at: new Date().toISOString(),
  });
  addDemoAudit(orgId, "user.invite", { email: email.trim().toLowerCase(), role });
  emitDemoChange();
  return { invited: true };
}

export function demoUpdateMemberRole(orgId: string, membershipId: string, role: OrgRole) {
  const s = getDemoState();
  const m = s.memberships.find((x) => x.org_id === orgId && x.id === membershipId);
  if (!m) throw new Error("Not found");
  if (m.role === "admin" && role !== "admin") {
    const admins = s.memberships.filter((x) => x.org_id === orgId && x.role === "admin");
    if (admins.length <= 1) throw new Error("Cannot remove last admin");
  }
  m.role = role;
  addDemoAudit(orgId, "member.role_update", { email: m.email ?? m.user_id, role });
  emitDemoChange();
  return { ok: true };
}

export function demoRemoveMember(orgId: string, membershipId: string) {
  const s = getDemoState();
  const m = s.memberships.find((x) => x.org_id === orgId && x.id === membershipId);
  if (!m) throw new Error("Not found");
  if (m.role === "admin") {
    const admins = s.memberships.filter((x) => x.org_id === orgId && x.role === "admin");
    if (admins.length <= 1) throw new Error("Cannot remove last admin");
  }
  s.memberships = s.memberships.filter((x) => !(x.org_id === orgId && x.id === membershipId));
  addDemoAudit(orgId, "member.remove", { email: m.email ?? m.user_id });
  emitDemoChange();
  return { ok: true };
}

export function demoRevokeInvitation(orgId: string, invitationId: string) {
  const s = getDemoState();
  const inv = s.invitations.find((x) => x.org_id === orgId && x.id === invitationId);
  if (!inv) throw new Error("Not found");
  s.invitations = s.invitations.filter((x) => !(x.org_id === orgId && x.id === invitationId));
  addDemoAudit(orgId, "invitation.revoke", { email: inv.email });
  emitDemoChange();
  return { ok: true };
}

export function demoCreateSelfPartner(partnerName: string): ConsoleOrg {
  const s = getDemoState();
  const org: ConsoleOrg = {
    id: randId(),
    name: partnerName.trim(),
    kind: "partner",
    parent_id: null,
    is_demo: false,
    is_test: false,
    expires_at: null,
    status: "active",
    sep_tenant_id: null,
    api_mode: "mock",
    mfa_required: false,
    contact_email: s.user.email,
    monthly_quota_ops: null,
    created_at: new Date().toISOString(),
  };
  s.orgs.push(org);
  s.memberships.push({
    id: randId(),
    org_id: org.id,
    user_id: s.user.uid,
    email: s.user.email,
    role: "admin",
    source: "manual",
  });
  addDemoAudit(org.id, "partner.self_create", { name: org.name });
  emitDemoChange();
  return org;
}

export function demoSaveSsoConnection(
  orgId: string,
  provider: "microsoft" | "okta",
  domain: string,
  enabled: boolean,
) {
  const s = getDemoState();
  const normalized = domain.trim().toLowerCase().replace(/^@/, "");
  const existing = s.ssoConnections.find((c) => c.email_domain === normalized);
  if (existing && existing.org_id !== orgId) throw new Error("Domain already used");
  if (existing) {
    existing.provider = provider;
    existing.enabled = enabled;
    emitDemoChange();
    return existing;
  }
  const row: ConsoleSsoConnection = {
    id: randId(),
    org_id: orgId,
    provider,
    email_domain: normalized,
    enabled,
    created_at: new Date().toISOString(),
  };
  s.ssoConnections.push(row);
  addDemoAudit(orgId, "sso.connection_save", { provider, domain: normalized, enabled });
  emitDemoChange();
  return row;
}

export function demoDeleteSsoConnection(orgId: string, connectionId: string) {
  const s = getDemoState();
  s.ssoConnections = s.ssoConnections.filter((c) => !(c.id === connectionId && c.org_id === orgId));
  s.ssoMappings = s.ssoMappings.filter((m) => m.connection_id !== connectionId);
  addDemoAudit(orgId, "sso.connection_delete", { id: connectionId });
  emitDemoChange();
  return { ok: true };
}

export function demoSaveSsoMapping(
  orgId: string,
  connectionId: string,
  group: string,
  targetOrgId: string,
  role: OrgRole,
) {
  const s = getDemoState();
  const existing = s.ssoMappings.find(
    (m) =>
      m.connection_id === connectionId && m.group_name === group && m.target_org_id === targetOrgId,
  );
  if (existing) existing.role = role;
  else {
    s.ssoMappings.push({
      id: randId(),
      connection_id: connectionId,
      group_name: group,
      target_org_id: targetOrgId,
      role,
    });
  }
  addDemoAudit(orgId, "sso.mapping_save", { group, target: targetOrgId, role });
  emitDemoChange();
  return { ok: true };
}

export function demoDeleteSsoMapping(orgId: string, mappingId: string) {
  const s = getDemoState();
  s.ssoMappings = s.ssoMappings.filter((m) => m.id !== mappingId);
  addDemoAudit(orgId, "sso.mapping_delete", { id: mappingId });
  emitDemoChange();
  return { ok: true };
}

export function demoGetWizardBriefing(): WizardBriefingResult {
  const s = getDemoState();
  const now = Date.now();
  const range = monthRangeUtc(now);
  const startMs = Date.parse(range.start);
  const endMs = Date.parse(range.end);
  const monthlyOpsByOrg: Record<string, number> = {};
  const lastLogByOrg: Record<string, string | null> = {};

  for (const u of s.usage) {
    if (u.metric === "operations") {
      const t = Date.parse(u.bucket);
      if (t >= startMs && t < endMs) {
        monthlyOpsByOrg[u.org_id] = (monthlyOpsByOrg[u.org_id] ?? 0) + u.count;
      }
    }
    const prev = lastLogByOrg[u.org_id];
    if (!prev || Date.parse(u.last_received_at) > Date.parse(prev)) {
      lastLogByOrg[u.org_id] = u.last_received_at;
    }
  }

  return computeWizardBriefing({
    orgs: s.orgs,
    memberships: s.memberships
      .filter((m) => m.user_id === s.user.uid)
      .map((m) => ({ org_id: m.org_id, role: m.role })),
    monthlyOpsByOrg,
    keys: s.keys,
    siem: s.siem,
    lastLogByOrg,
    kmaasConfigured: true,
    isDemoMode: true,
    wizardState: s.wizardState,
    now,
  });
}

export function demoUpdateWizardState(patch: {
  completeOnboarding?: boolean;
  resetOnboarding?: boolean;
  onboardingStep?: number;
  snoozeAlertId?: string;
  snoozeHours?: number;
  clearSnoozes?: boolean;
  markBriefingSeen?: boolean;
}): UserWizardState {
  const s = getDemoState();
  const now = Date.now();
  const next = normalizeWizardState(s.wizardState);
  const dismissed = { ...next.dismissedAlerts };

  if (patch.clearSnoozes) {
    for (const k of Object.keys(dismissed)) delete dismissed[k];
  }
  if (patch.snoozeAlertId) {
    const hours = Math.max(1, Math.min(patch.snoozeHours ?? 24, 720));
    dismissed[patch.snoozeAlertId] = new Date(now + hours * 3600000).toISOString();
  }
  if (patch.onboardingStep !== undefined) {
    next.onboardingStep = Math.max(0, Math.min(2, Math.floor(patch.onboardingStep)));
  }
  if (patch.completeOnboarding) {
    next.onboardingCompletedAt = new Date(now).toISOString();
    next.onboardingStep = 2;
  }
  if (patch.resetOnboarding) {
    next.onboardingCompletedAt = null;
    next.onboardingStep = 0;
  }
  if (patch.markBriefingSeen) {
    next.lastBriefingSeenAt = new Date(now).toISOString();
  }

  s.wizardState = {
    onboardingCompletedAt: next.onboardingCompletedAt,
    onboardingStep: next.onboardingStep,
    dismissedAlerts: dismissed,
    lastBriefingSeenAt: next.lastBriefingSeenAt,
  };
  emitDemoChange();
  return s.wizardState;
}
