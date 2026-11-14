import { describe, expect, it } from "vitest";
import { expiryState, extendedExpiry, healthState } from "@/lib/tenant-lifecycle";

const now = Date.parse("2026-11-13T12:00:00Z");
const inDays = (d: number) => new Date(now + d * 86400000).toISOString();

describe("Test tenant expiry", () => {
  it("ignores production tenants", () =>
    expect(expiryState({ is_test: false, expires_at: inDays(1) }, now).phase).toBe("none"));
  it("warns 7 days before expiry", () =>
    expect(expiryState({ is_test: true, expires_at: inDays(7) }, now)).toEqual({
      phase: "soon",
      daysLeft: 7,
    }));
  it("does not warn 8 days before", () =>
    expect(expiryState({ is_test: true, expires_at: inDays(8) }, now).phase).toBe("ok"));
  it("is expired once the date passes", () =>
    expect(expiryState({ is_test: true, expires_at: inDays(-1) }, now).phase).toBe("expired"));
  it("is expired when suspended", () =>
    expect(
      expiryState({ is_test: true, expires_at: inDays(3), status: "suspended" }, now).phase,
    ).toBe("expired"));
  it("extends 30 days from today when already expired", () =>
    expect(extendedExpiry(inDays(-5), now)).toBe(inDays(30)));
  it("extends 30 days from the current expiry when still running", () =>
    expect(extendedExpiry(inDays(4), now)).toBe(inDays(34)));
});

describe("Tenant health", () => {
  const h = (hoursAgo: number | null, siem: any[] = []) =>
    healthState(
      hoursAgo === null ? null : new Date(now - hoursAgo * 3600000).toISOString(),
      siem,
      now,
    ).level;
  it("flags no logs ever", () => expect(h(null)).toBe("never"));
  it("flags silence after 24 h", () => expect(h(25)).toBe("silent"));
  it("is ok within 24 h", () => expect(h(23)).toBe("ok"));
  it("flags an enabled failing SIEM", () =>
    expect(h(1, [{ enabled: true, last_status: "HTTP 500" }])).toBe("siem_error"));
  it("ignores disabled SIEM errors", () =>
    expect(h(1, [{ enabled: false, last_status: "HTTP 500" }])).toBe("ok"));
});
