import { describe, expect, it } from "vitest";
import { auditToCsv, filterAudit, mfaRequiredFor, rotationState } from "@/lib/security-rules";

const now = Date.parse("2026-11-13T12:00:00Z");
const ago = (d: number) => new Date(now - d * 86400000).toISOString();

describe("MFA imposed by an organization", () => {
  const orgs = [
    { id: "platform", parent_id: null, mfa_required: false },
    { id: "partner", parent_id: "platform", mfa_required: true },
    { id: "customer", parent_id: "partner", mfa_required: false },
    { id: "other", parent_id: "platform", mfa_required: false },
  ];
  it("applies a partner requirement to its customers' users", () =>
    expect(mfaRequiredFor(["customer"], orgs)).toBe(true));
  it("does not apply to unrelated partners", () =>
    expect(mfaRequiredFor(["other"], orgs)).toBe(false));
  it("does not apply upward to the platform", () =>
    expect(mfaRequiredFor(["platform"], orgs)).toBe(false));
});

describe("Key rotation schedule", () => {
  const key = (rotation_days: number | null, rotatedDaysAgo: number, status = "active") => ({
    rotation_days,
    rotated_at: ago(rotatedDaysAgo),
    created_at: ago(400),
    status,
  });
  it("is due after the chosen period", () =>
    expect(rotationState(key(30, 30), now).due).toBe(true));
  it("is not due before the period", () => expect(rotationState(key(30, 29), now).due).toBe(false));
  it("alerts after 90 days when no schedule is set", () =>
    expect(rotationState(key(null, 90), now)).toMatchObject({ due: true, scheduled: false }));
  it("never flags disabled keys", () =>
    expect(rotationState(key(30, 100, "disabled"), now).due).toBe(false));
});

describe("Audit filters and export", () => {
  const rows = [
    { created_at: ago(1), actor_email: "alice@x.com", action: "key.create", details: { a: 1 } },
    { created_at: ago(40), actor_email: "bob@x.com", action: "user.invite", details: null },
  ];
  it("filters by period", () => expect(filterAudit(rows, { sinceDays: 30 }, now)).toHaveLength(1));
  it("filters by actor", () =>
    expect(filterAudit(rows, { actor: "BOB" }, now)[0]!.action).toBe("user.invite"));
  it("filters by action", () => expect(filterAudit(rows, { action: "key" }, now)).toHaveLength(1));
  it("neutralizes spreadsheet formulas in CSV", () =>
    expect(
      auditToCsv([{ created_at: "d", actor_email: "=cmd()", action: "a", details: null }]),
    ).toContain(`"'=cmd()"`));
});
