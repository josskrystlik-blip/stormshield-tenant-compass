import { describe, expect, it } from "vitest";
import {
  monthRangeUtc,
  quotaState,
  summarizePartnerQuotas,
  worstQuotaLevel,
} from "@/lib/quota-rules";

describe("quota-rules", () => {
  it("computes UTC month range accurately", () => {
    const ms = Date.UTC(2026, 11, 15, 18, 30, 0);
    expect(monthRangeUtc(ms)).toEqual({
      start: "2026-12-01T00:00:00.000Z",
      end: "2027-01-01T00:00:00.000Z",
      key: "2026-12",
    });
  });

  it("handles unlimited, invalid, and zero quotas as level none", () => {
    expect(quotaState(500, null)).toEqual({
      used: 500,
      limit: null,
      ratio: null,
      percent: null,
      level: "none",
    });
    expect(quotaState(-10, 0)).toEqual({
      used: 0,
      limit: null,
      ratio: null,
      percent: null,
      level: "none",
    });
    expect(quotaState(100, -50).level).toBe("none");
  });

  it("triggers ok below 80%, warning at 80%-99%, and exceeded at 100%+", () => {
    expect(quotaState(799, 1000)).toMatchObject({ level: "ok", percent: 80 });
    expect(quotaState(790, 1000)).toMatchObject({ level: "ok", percent: 79 });
    expect(quotaState(800, 1000)).toMatchObject({ level: "warning", percent: 80 });
    expect(quotaState(999, 1000)).toMatchObject({ level: "warning", percent: 100 });
    expect(quotaState(1000, 1000)).toMatchObject({ level: "exceeded", percent: 100 });
    expect(quotaState(1250, 1000)).toMatchObject({ level: "exceeded", percent: 125 });
  });

  it("returns worst quota level by severity", () => {
    expect(worstQuotaLevel([])).toBe("none");
    expect(worstQuotaLevel(["none", "ok"])).toBe("ok");
    expect(worstQuotaLevel(["ok", "warning", "none"])).toBe("warning");
    expect(worstQuotaLevel(["warning", "exceeded", "ok"])).toBe("exceeded");
  });

  it("aggregates partner quotas across customers", () => {
    const customers = [
      { id: "c1", is_test: false, expires_at: null, status: "active", monthly_quota_ops: 1000 },
      {
        id: "c2",
        is_test: true,
        expires_at: "2026-12-28T00:00:00.000Z",
        status: "active",
        monthly_quota_ops: 500,
      },
      { id: "c3", is_test: false, expires_at: null, status: "active", monthly_quota_ops: null },
    ];
    const ops = { c1: 1120, c2: 430, c3: 100 };
    const summary = summarizePartnerQuotas("p1", customers, ops, (c) => c.is_test);
    expect(summary).toEqual({
      partnerId: "p1",
      customerCount: 3,
      testCount: 1,
      expiringSoonCount: 1,
      usedOps: 1650,
      totalQuotaOps: 1500,
      warningCount: 1,
      exceededCount: 1,
      worstLevel: "exceeded",
    });
  });
});
