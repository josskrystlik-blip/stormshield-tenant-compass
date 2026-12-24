// Pure rules for monthly tenant quotas and soft alerts (80% warning, 100% exceeded).

export const QUOTA_WARNING_RATIO = 0.8;
export const QUOTA_EXCEEDED_RATIO = 1.0;

export type QuotaLevel = "none" | "ok" | "warning" | "exceeded";

export interface QuotaStatus {
  used: number;
  limit: number | null;
  ratio: number | null;
  percent: number | null;
  level: QuotaLevel;
}

export function monthRangeUtc(now = Date.now()): { start: string; end: string; key: string } {
  const d = new Date(now);
  const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1, 0, 0, 0, 0));
  const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  return { start: start.toISOString(), end: end.toISOString(), key };
}

export function monthRangeForKey(key?: string): { start: string; end: string; key: string } {
  if (!key || !/^\d{4}-(0[1-9]|1[0-2])$/.test(key)) return monthRangeUtc();
  const [yStr, mStr] = key.split("-");
  const y = Number(yStr);
  const m = Number(mStr) - 1;
  const start = new Date(Date.UTC(y, m, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(y, m + 1, 1, 0, 0, 0, 0));
  return { start: start.toISOString(), end: end.toISOString(), key };
}

export function recentMonthKeys(count = 6, now = Date.now()): string[] {
  const d = new Date(now);
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const dt = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1));
    out.push(`${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

export function quotaState(used: number, limit: number | null | undefined): QuotaStatus {
  const safeUsed = Math.max(0, Number.isFinite(used) ? Math.floor(used) : 0);
  if (limit == null || !Number.isFinite(limit) || limit <= 0) {
    return { used: safeUsed, limit: null, ratio: null, percent: null, level: "none" };
  }
  const safeLimit = Math.floor(limit);
  const ratio = safeUsed / safeLimit;
  const percent = Math.round(ratio * 100);
  const level: QuotaLevel =
    ratio >= QUOTA_EXCEEDED_RATIO ? "exceeded" : ratio >= QUOTA_WARNING_RATIO ? "warning" : "ok";
  return { used: safeUsed, limit: safeLimit, ratio, percent, level };
}

export function worstQuotaLevel(levels: QuotaLevel[]): QuotaLevel {
  if (levels.includes("exceeded")) return "exceeded";
  if (levels.includes("warning")) return "warning";
  if (levels.includes("ok")) return "ok";
  return "none";
}

export interface PartnerQuotaSummary {
  partnerId: string;
  customerCount: number;
  testCount: number;
  expiringSoonCount: number;
  usedOps: number;
  totalQuotaOps: number | null;
  warningCount: number;
  exceededCount: number;
  worstLevel: QuotaLevel;
}

export function summarizePartnerQuotas(
  partnerId: string,
  customers: {
    id: string;
    is_test: boolean;
    expires_at: string | null;
    status: string;
    monthly_quota_ops: number | null;
  }[],
  monthlyOpsByOrg: Record<string, number>,
  isExpiringSoon: (c: { is_test: boolean; expires_at: string | null; status: string }) => boolean,
): PartnerQuotaSummary {
  let usedOps = 0;
  let totalQuota = 0;
  let hasQuota = false;
  let warningCount = 0;
  let exceededCount = 0;
  let testCount = 0;
  let expiringSoonCount = 0;
  const levels: QuotaLevel[] = [];

  for (const c of customers) {
    const used = monthlyOpsByOrg[c.id] ?? 0;
    usedOps += used;
    if (c.is_test) testCount++;
    if (isExpiringSoon(c)) expiringSoonCount++;
    if (c.monthly_quota_ops != null && c.monthly_quota_ops > 0) {
      hasQuota = true;
      totalQuota += c.monthly_quota_ops;
    }
    const q = quotaState(used, c.monthly_quota_ops);
    levels.push(q.level);
    if (q.level === "warning") warningCount++;
    if (q.level === "exceeded") exceededCount++;
  }

  return {
    partnerId,
    customerCount: customers.length,
    testCount,
    expiringSoonCount,
    usedOps,
    totalQuotaOps: hasQuota ? totalQuota : null,
    warningCount,
    exceededCount,
    worstLevel: worstQuotaLevel(levels),
  };
}
