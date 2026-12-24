import { describe, expect, it } from "vitest";
import { buildMonthlyReport, monthlyReportToCsv } from "@/lib/monthly-report";
import type { ConsoleOrg } from "@/lib/console-types";

const baseOrg = (overrides: Partial<ConsoleOrg>): ConsoleOrg => ({
  id: "o1",
  name: "Org",
  kind: "customer",
  parent_id: "p1",
  is_demo: false,
  is_test: false,
  expires_at: null,
  status: "active",
  sep_tenant_id: null,
  api_mode: "mock",
  mfa_required: false,
  contact_email: null,
  monthly_quota_ops: null,
  created_at: "2026-01-01T00:00:00.000Z",
  ...overrides,
});

describe("monthly-report", () => {
  it("builds summary sorted by alert severity then operations", () => {
    const orgs: ConsoleOrg[] = [
      baseOrg({ id: "p1", name: "Partner A", kind: "partner", parent_id: null }),
      baseOrg({ id: "c1", name: "Normal Corp", monthly_quota_ops: 1000 }),
      baseOrg({ id: "c2", name: "Warn Corp", monthly_quota_ops: 1000, is_test: true }),
      baseOrg({ id: "c3", name: "Over Corp", monthly_quota_ops: 500 }),
      baseOrg({ id: "c4", name: "Unlimited Corp", monthly_quota_ops: null }),
    ];
    const report = buildMonthlyReport("2026-12", orgs, {
      c1: 300,
      c2: 850,
      c3: 600,
      c4: 2000,
    });

    expect(report.totalCustomers).toBe(4);
    expect(report.totalOps).toBe(3750);
    expect(report.totalQuotaOps).toBe(2500);
    expect(report.warningCount).toBe(1);
    expect(report.exceededCount).toBe(1);
    expect(report.rows.map((r) => r.orgId)).toEqual(["c3", "c2", "c1", "c4"]);
    expect(report.rows[0]?.partnerName).toBe("Partner A");
  });

  it("escapes CSV fields and neutralizes formula injection", () => {
    const orgs: ConsoleOrg[] = [
      baseOrg({ id: "p1", name: '=HYPERLINK("bad")', kind: "partner", parent_id: null }),
      baseOrg({ id: "c1", name: 'Acme, "EU"', monthly_quota_ops: 100 }),
    ];
    const report = buildMonthlyReport("2026-12", orgs, { c1: 80 });
    const csv = monthlyReportToCsv(report);
    const lines = csv.split("\n");
    expect(lines[0]).toContain("month_utc,partner,customer");
    expect(lines[1]).toContain(`"'=HYPERLINK(""bad"")"`);
    expect(lines[1]).toContain(`"Acme, ""EU"""`);
    expect(lines[1]).toContain(",80,100,80,warning");
  });
});
