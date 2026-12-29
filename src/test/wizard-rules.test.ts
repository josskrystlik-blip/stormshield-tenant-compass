import { describe, expect, it } from "vitest";
import { computeWizardBriefing, normalizeWizardState } from "@/lib/wizard-rules";
import { demoGetWizardBriefing, demoUpdateWizardState, resetDemoState } from "@/lib/demo-store";
import type { ConsoleKey, ConsoleOrg, ConsoleSiemDestination } from "@/lib/console-types";

const NOW = Date.parse("2026-12-29T10:00:00Z");
const DAY = 86400000;

function makeOrg(overrides: Partial<ConsoleOrg> = {}): ConsoleOrg {
  return {
    id: "00000000-0000-4000-8000-000000000101",
    name: "Client Alpha",
    kind: "customer",
    parent_id: "00000000-0000-4000-8000-000000000010",
    is_demo: false,
    is_test: false,
    expires_at: null,
    status: "active",
    sep_tenant_id: "sep-alpha",
    api_mode: "mock",
    mfa_required: false,
    contact_email: "sec@alpha.example",
    monthly_quota_ops: 10000,
    created_at: new Date(NOW - 100 * DAY).toISOString(),
    ...overrides,
  };
}

describe("computeWizardBriefing", () => {
  const platformOrg = makeOrg({
    id: "00000000-0000-4000-8000-000000000001",
    name: "Stormshield Platform",
    kind: "platform",
    parent_id: null,
    sep_tenant_id: null,
    monthly_quota_ops: null,
  });

  const partnerOrg = makeOrg({
    id: "00000000-0000-4000-8000-000000000010",
    name: "Partner Cyber",
    kind: "partner",
    parent_id: platformOrg.id,
    sep_tenant_id: null,
    monthly_quota_ops: null,
  });

  it("detects test expiry, quota alerts, overdue key rotation, SIEM failures, log silence, and KMaaS gaps", () => {
    const cust1 = makeOrg({
      id: "00000000-0000-4000-8000-000000000101",
      name: "Banque Alpine",
      monthly_quota_ops: 1000,
      api_mode: "live",
      sep_tenant_id: null, // live mode missing tenant ID
    });
    const cust2 = makeOrg({
      id: "00000000-0000-4000-8000-000000000102",
      name: "POC Medipole",
      is_test: true,
      expires_at: new Date(NOW + 3 * DAY).toISOString(),
      monthly_quota_ops: 5000,
    });

    const keys: ConsoleKey[] = [
      {
        id: "k1",
        org_id: cust1.id,
        module: "kas",
        display_name: "kas-main",
        algorithm: "AES-256-GCM",
        status: "active",
        version_count: 2,
        rotation_days: 90,
        rotated_at: new Date(NOW - 95 * DAY).toISOString(),
        created_at: new Date(NOW - 120 * DAY).toISOString(),
        updated_at: new Date(NOW - 95 * DAY).toISOString(),
      },
    ];

    const siem: ConsoleSiemDestination[] = [
      {
        id: "s1",
        org_id: cust2.id,
        name: "Splunk POC",
        kind: "splunk_hec",
        endpoint: "https://splunk.example.com/hec",
        format: "json",
        enabled: true,
        last_status: "HTTP 503",
        last_sent_at: new Date(NOW - 3600000).toISOString(),
        created_at: new Date(NOW - 10 * DAY).toISOString(),
      },
    ];

    const result = computeWizardBriefing({
      orgs: [platformOrg, partnerOrg, cust1, cust2],
      memberships: [{ org_id: platformOrg.id, role: "admin" }],
      monthlyOpsByOrg: { [cust1.id]: 1150, [cust2.id]: 200 },
      keys,
      siem,
      lastLogByOrg: {
        [cust1.id]: new Date(NOW - 48 * 3600000).toISOString(), // silent > 24h
        [cust2.id]: new Date(NOW - 1 * 3600000).toISOString(),
      },
      kmaasConfigured: false,
      isDemoMode: false,
      wizardState: null,
      now: NOW,
    });

    const categories = result.activeItems.map((i) => i.category);
    expect(categories).toContain("quota");
    expect(categories).toContain("siem");
    expect(categories).toContain("expiry");
    expect(categories).toContain("key_rotation");
    expect(categories).toContain("logs_silence");
    expect(categories).toContain("kmaas_config");

    expect(result.summary.impactedCustomersCount).toBe(2);
    expect(result.summary.impactedPartnersCount).toBe(1);
    expect(result.summary.criticalCount).toBe(2); // quota exceeded + siem error
    // Critical items come before warnings and info
    expect(result.activeItems[0]?.severity).toBe("critical");
  });

  it("excludes demo organizations and snoozed alerts until their snooze expires", () => {
    const demoCust = makeOrg({
      id: "00000000-0000-4000-8000-000000000301",
      name: "Demo Tenant",
      is_demo: true,
      monthly_quota_ops: 100,
    });
    const realCust = makeOrg({
      id: "00000000-0000-4000-8000-000000000105",
      name: "Nordic Grid",
      monthly_quota_ops: 1000,
    });

    const firstPass = computeWizardBriefing({
      orgs: [partnerOrg, demoCust, realCust],
      memberships: [{ org_id: partnerOrg.id, role: "operator" }],
      monthlyOpsByOrg: { [demoCust.id]: 999, [realCust.id]: 850 },
      keys: [],
      siem: [],
      lastLogByOrg: {},
      kmaasConfigured: true,
      isDemoMode: false,
      wizardState: {},
      now: NOW,
    });

    expect(firstPass.allItems).toHaveLength(1);
    expect(firstPass.allItems[0]?.orgId).toBe(realCust.id);
    expect(firstPass.allItems[0]?.canManage).toBe(true);
    expect(firstPass.allItems[0]?.isAdmin).toBe(false);

    const snoozedId = firstPass.allItems[0]!.id;
    const secondPass = computeWizardBriefing({
      orgs: [partnerOrg, demoCust, realCust],
      memberships: [{ org_id: partnerOrg.id, role: "operator" }],
      monthlyOpsByOrg: { [demoCust.id]: 999, [realCust.id]: 850 },
      keys: [],
      siem: [],
      lastLogByOrg: {},
      kmaasConfigured: true,
      isDemoMode: false,
      wizardState: {
        dismissedAlerts: {
          [snoozedId]: new Date(NOW + 12 * 3600000).toISOString(),
        },
      },
      now: NOW,
    });

    expect(secondPass.allItems).toHaveLength(1);
    expect(secondPass.activeItems).toHaveLength(0);
    expect(secondPass.summary.snoozedCount).toBe(1);
  });

  it("normalizes corrupted or partial wizard state safely", () => {
    expect(
      normalizeWizardState({
        onboardingStep: 99,
        onboardingCompletedAt: "2026-12-29T00:00:00Z",
        dismissedAlerts: { ok: "2026-12-30T00:00:00Z", bad: 123 as unknown as string },
      }),
    ).toEqual({
      onboardingStep: 2,
      onboardingCompletedAt: "2026-12-29T00:00:00Z",
      dismissedAlerts: { ok: "2026-12-30T00:00:00Z" },
      lastBriefingSeenAt: null,
    });
  });

  it("surfaces real actionable demo alerts and persists onboarding/snooze updates", () => {
    resetDemoState();
    const initial = demoGetWizardBriefing();
    expect(initial.state.onboardingCompletedAt).toBeNull();
    expect(initial.activeItems.length).toBeGreaterThanOrEqual(4);

    const firstAlert = initial.activeItems[0]!;
    const updated = demoUpdateWizardState({
      completeOnboarding: true,
      snoozeAlertId: firstAlert.id,
      snoozeHours: 24,
    });
    expect(updated.onboardingCompletedAt).not.toBeNull();

    const afterSnooze = demoGetWizardBriefing();
    expect(afterSnooze.activeItems.length).toBe(initial.activeItems.length - 1);
    expect(afterSnooze.summary.snoozedCount).toBe(1);

    demoUpdateWizardState({ clearSnoozes: true });
    expect(demoGetWizardBriefing().activeItems.length).toBe(initial.activeItems.length);
  });
});
