import type { ConsoleOrg } from "./console-types.ts";
import { quotaState, type QuotaLevel } from "./quota-rules.ts";

export interface MonthlyReportRow {
  month: string;
  orgId: string;
  orgName: string;
  partnerName: string;
  isTest: boolean;
  isDemo: boolean;
  status: string;
  apiMode: string;
  usedOps: number;
  quotaOps: number | null;
  percent: number | null;
  alertLevel: QuotaLevel;
}

export interface MonthlyReportSummary {
  month: string;
  totalCustomers: number;
  totalOps: number;
  totalQuotaOps: number | null;
  warningCount: number;
  exceededCount: number;
  rows: MonthlyReportRow[];
}

export function buildMonthlyReport(
  month: string,
  orgs: ConsoleOrg[],
  monthlyOpsByOrg: Record<string, number>,
): MonthlyReportSummary {
  const byId = new Map(orgs.map((o) => [o.id, o]));
  const customers = orgs.filter((o) => o.kind === "customer");

  let totalOps = 0;
  let totalQuota = 0;
  let hasQuota = false;
  let warningCount = 0;
  let exceededCount = 0;

  const rows: MonthlyReportRow[] = customers
    .map((org) => {
      const usedOps = monthlyOpsByOrg[org.id] ?? 0;
      const q = quotaState(usedOps, org.monthly_quota_ops);
      totalOps += q.used;
      if (q.limit != null) {
        hasQuota = true;
        totalQuota += q.limit;
      }
      if (q.level === "warning") warningCount++;
      if (q.level === "exceeded") exceededCount++;
      const partnerName = org.parent_id ? (byId.get(org.parent_id)?.name ?? "—") : "—";
      return {
        month,
        orgId: org.id,
        orgName: org.name,
        partnerName,
        isTest: org.is_test,
        isDemo: org.is_demo,
        status: org.status,
        apiMode: org.api_mode,
        usedOps: q.used,
        quotaOps: q.limit,
        percent: q.percent,
        alertLevel: q.level,
      };
    })
    .sort((a, b) => {
      const rank: Record<QuotaLevel, number> = { exceeded: 3, warning: 2, ok: 1, none: 0 };
      const diff = rank[b.alertLevel] - rank[a.alertLevel];
      return diff !== 0 ? diff : b.usedOps - a.usedOps;
    });

  return {
    month,
    totalCustomers: customers.length,
    totalOps,
    totalQuotaOps: hasQuota ? totalQuota : null,
    warningCount,
    exceededCount,
    rows,
  };
}

function escapeCsvCell(value: string | number | boolean | null): string {
  const raw = value == null ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

export function monthlyReportToCsv(report: MonthlyReportSummary): string {
  const header = [
    "month_utc",
    "partner",
    "customer",
    "org_id",
    "type",
    "status",
    "api_mode",
    "operations",
    "monthly_quota_ops",
    "usage_percent",
    "alert_level",
  ];
  const lines = [header.join(",")];
  for (const r of report.rows) {
    const type = r.isDemo ? "demo" : r.isTest ? "test" : "production";
    lines.push(
      [
        r.month,
        r.partnerName,
        r.orgName,
        r.orgId,
        type,
        r.status,
        r.apiMode,
        r.usedOps,
        r.quotaOps ?? "",
        r.percent ?? "",
        r.alertLevel,
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  return lines.join("\n");
}
