import { describe, it, expect } from "vitest";
import {
  normalizeLogBatch,
  parseLogBatch,
  summarizeUsage,
  usageToCsv,
  type UsageCounter,
} from "@/lib/log-statistics";
const now = new Date("2026-11-14T12:00:00Z");
const log = {
  log_version: 2,
  timestamp: "2026-11-14T10:00:00Z",
  severity: "info",
  kind: "domain",
  category: "kas",
  action: "encrypt",
  correlation_id: "request-1",
  tenant_id: "tenant",
};
describe("KmaaS statistics", () => {
  it("exports aggregate counts and neutralizes spreadsheet formulas", () => {
    const csv = usageToCsv([
      {
        org_id: "tenant",
        bucket: "2026-11-14T10:00:00Z",
        module: "kas",
        operation: "=SUM(1)",
        outcome: "success",
        metric: "operations",
        count: 123,
        last_received_at: "2026-11-14T10:00:00Z",
      },
    ]);
    expect(csv.split("\n")[1]).toContain('"\'=SUM(1)"');
    expect(csv.split("\n")[1]).toContain('"123"');
  });
  it("reads all JSON and NDJSON records", () => {
    expect(parseLogBatch(JSON.stringify([log, log]))).toHaveLength(2);
    expect(parseLogBatch(`${JSON.stringify(log)}\n${JSON.stringify(log)}`)).toHaveLength(2);
  });
  it("rejects batches above 5000 without truncation", () => {
    expect(() => parseLogBatch(JSON.stringify(Array.from({ length: 5001 }, () => log)))).toThrow(
      "batch size",
    );
  });
  it("rejects invalid records rather than silently dropping them", () => {
    expect(() => parseLogBatch("[null]")).toThrow();
    expect(() => parseLogBatch("bad json")).toThrow();
  });
  it("deduplicates retransmissions independent of field order", async () => {
    const [a, b] = await normalizeLogBatch(
      [log, Object.fromEntries(Object.entries(log).reverse())],
      "tenant",
      now,
    );
    expect(a?.fingerprint).toBe(b?.fingerprint);
    expect(a?.fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(Object.keys(a ?? {})).not.toContain("raw");
    expect(JSON.stringify(a)).not.toContain("request-1");
  });
  it("correlates business actions without counting HTTP or setup as operations", async () => {
    const events = await normalizeLogBatch(
      [
        log,
        { ...log, timestamp: "2026-11-14T10:00:01Z" },
        { ...log, kind: "http", category: "request", action: "receive" },
        { ...log, action: "setup" },
      ],
      "tenant",
      now,
    );
    expect(events[0]?.operation_fingerprint).toBe(events[1]?.operation_fingerprint);
    expect(events[0]?.fingerprint).not.toBe(events[1]?.fingerprint);
    expect(events[2]?.operation_fingerprint).toBeNull();
    expect(events[3]?.operation_fingerprint).toBeNull();
  });
  it("separates tenants and refuses mismatched tenant IDs", async () => {
    await expect(normalizeLogBatch([log], "other", now)).rejects.toThrow("Tenant mismatch");
    const [a] = await normalizeLogBatch([log], "tenant", now);
    const [b] = await normalizeLogBatch([{ ...log, tenant_id: "other" }], "other", now);
    expect(a?.operation_fingerprint).not.toBe(b?.operation_fingerprint);
  });
  it.each(["emerg", "alert", "crit", "err"])("recognizes %s as failure", async (severity) => {
    expect((await normalizeLogBatch([{ ...log, severity }], "tenant", now))[0]?.outcome).toBe(
      "failure",
    );
  });
  it("recognizes error objects and preserves unknown results", async () => {
    const rows = await normalizeLogBatch(
      [
        { ...log, error: { code: 2032002 } },
        { ...log, severity: "debug" },
      ],
      "tenant",
      now,
    );
    expect(rows.map((r) => r.outcome)).toEqual(["failure", "unknown"]);
  });
  it("normalizes timestamps crossing the UTC day boundary", async () => {
    expect(
      (
        await normalizeLogBatch([{ ...log, timestamp: "2026-11-14T00:30:00+02:00" }], "tenant", now)
      )[0]?.occurred_at,
    ).toBe("2026-11-13T22:30:00.000Z");
  });
  it("rejects missing, invalid, future timestamps and unsupported versions", async () => {
    for (const value of [
      { ...log, timestamp: undefined },
      { ...log, timestamp: "garbage" },
      { ...log, timestamp: "2026-11-15T00:00:00Z" },
      { ...log, log_version: 1 },
    ])
      await expect(normalizeLogBatch([value], "tenant", now)).rejects.toThrow();
  });
  it("sums counters, not row count, and distinguishes legacy data", () => {
    const row: UsageCounter = {
      org_id: "tenant",
      bucket: "2026-11-14T10:00:00Z",
      module: "kas",
      operation: "encrypt",
      outcome: "success",
      metric: "operations",
      count: 25000,
      last_received_at: "2026-11-14T10:00:00Z",
    };
    const result = summarizeUsage([
      row,
      { ...row, metric: "logs", count: 50000 },
      { ...row, outcome: "failure", count: 4 },
      { ...row, metric: "legacy", count: 100 },
    ]);
    expect(result.operations).toBe(25004);
    expect(result.logs).toBe(50000);
    expect(result.failures).toBe(4);
    expect(result.legacy).toBe(100);
    expect(result.hours[10]?.operations).toBe(25004);
    expect(result.byModule).toEqual([["kas", 25004]]);
  });
});
