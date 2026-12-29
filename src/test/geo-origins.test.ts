import { describe, expect, it } from "vitest";
import {
  extractClientIpFromLog,
  flowSeverity,
  getCountryLabel,
  summarizeGeoCounters,
} from "@/lib/geo-origins";
import { resolveCountryFromIp } from "@/lib/geo-origins.server";
import { summarizeUsage, type UsageCounter } from "@/lib/log-statistics";

describe("extractClientIpFromLog", () => {
  it("extracts client IPs from common flat and nested fields", () => {
    expect(extractClientIpFromLog({ client_ip: "193.51.144.1" })).toBe("193.51.144.1");
    expect(extractClientIpFromLog({ src_ip: "8.8.8.8, 10.0.0.1" })).toBe("8.8.8.8");
    expect(extractClientIpFromLog({ http: { client_ip: "1.1.1.1:443" } })).toBe("1.1.1.1");
    expect(extractClientIpFromLog({ source: { ip: "[2001:4860:4860::8888]:443" } })).toBe(
      "2001:4860:4860::8888",
    );
  });

  it("ignores missing or invalid values", () => {
    expect(extractClientIpFromLog({})).toBeNull();
    expect(extractClientIpFromLog({ client_ip: "not-an-ip" })).toBeNull();
    expect(extractClientIpFromLog({ client_ip: 12345 })).toBeNull();
  });
});

describe("resolveCountryFromIp", () => {
  it("maps public IPs offline to lowercase ISO country codes and skips loopback", async () => {
    expect(await resolveCountryFromIp("193.51.144.1")).toBe("fr");
    expect(await resolveCountryFromIp("8.8.8.8")).toBe("us");
    expect(await resolveCountryFromIp("127.0.0.1")).toBeNull();
  });
});

describe("summarizeGeoCounters", () => {
  const rows: UsageCounter[] = [
    {
      org_id: "org-1",
      bucket: "2026-12-24T10:00:00.000Z",
      module: "fr",
      operation: "kas",
      outcome: "success",
      metric: "geo",
      count: 90,
      last_received_at: "2026-12-24T10:05:00.000Z",
    },
    {
      org_id: "org-1",
      bucket: "2026-12-24T11:00:00.000Z",
      module: "fr",
      operation: "dke",
      outcome: "failure",
      metric: "geo",
      count: 10,
      last_received_at: "2026-12-24T11:05:00.000Z",
    },
    {
      org_id: "org-1",
      bucket: "2026-12-24T10:00:00.000Z",
      module: "ru",
      operation: "kas",
      outcome: "failure",
      metric: "geo",
      count: 25,
      last_received_at: "2026-12-24T10:15:00.000Z",
    },
    {
      org_id: "org-1",
      bucket: "2026-12-24T10:00:00.000Z",
      module: "kas",
      operation: "unwrap",
      outcome: "success",
      metric: "operations",
      count: 100,
      last_received_at: "2026-12-24T10:00:00.000Z",
    },
  ];

  it("aggregates only geo counters and sorts by total descending", () => {
    const out = summarizeGeoCounters(rows);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({
      country: "FR",
      success: 90,
      failure: 10,
      total: 100,
      failureRate: 0.1,
    });
    expect(out[1]).toMatchObject({
      country: "RU",
      success: 0,
      failure: 25,
      total: 25,
      failureRate: 1,
    });
    expect(flowSeverity(out[0]!.failureRate)).toBe("warning");
    expect(flowSeverity(out[1]!.failureRate)).toBe("high");
    expect(getCountryLabel("DE", "fr")).toBe("Allemagne");
    expect(getCountryLabel("DE", "en")).toBe("Germany");
  });

  it("does not pollute summarizeUsage operation or log counts", () => {
    const summary = summarizeUsage(rows);
    expect(summary.operations).toBe(100);
    expect(summary.logs).toBe(0);
    expect(summary.failures).toBe(0);
  });
});
