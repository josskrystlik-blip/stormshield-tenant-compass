import { describe, expect, it } from "vitest";
import {
  desiredMemberships,
  emailDomain,
  extractGroups,
  normalizeDomain,
  planSync,
  ssoProviderOf,
} from "@/lib/sso-rules";

describe("SSO rules", () => {
  it("accepts a company domain and rejects public or malformed ones", () => {
    expect(normalizeDomain(" @Acme.COM ")).toBe("acme.com");
    expect(() => normalizeDomain("gmail.com")).toThrow();
    expect(() => normalizeDomain("outlook.com")).toThrow();
    expect(() => normalizeDomain("not a domain")).toThrow();
  });
  it("reads the email domain", () => {
    expect(emailDomain("Jo@Acme.com")).toBe("acme.com");
    expect(emailDomain("nope")).toBeNull();
  });
  it("only Entra ID and Okta sign-ins count as SSO", () => {
    expect(ssoProviderOf("azure")).toBe("microsoft");
    expect(ssoProviderOf("custom:app-oidc")).toBe("okta");
    expect(ssoProviderOf("google")).toBeNull();
    expect(ssoProviderOf("email")).toBeNull();
  });
  it("collects groups from metadata and identities", () => {
    expect(
      extractGroups({ custom_claims: { groups: ["SEP-Admins"] } }, [
        { identity_data: { groups: ["SEP-Viewers", "SEP-Admins"] } },
      ]).sort(),
    ).toEqual(["SEP-Admins", "SEP-Viewers"]);
    expect(extractGroups(null, [])).toEqual([]);
  });
  it("keeps the highest role per organization, case-insensitive group match", () => {
    const d = desiredMemberships(
      ["sep-admins", "SEP-Viewers"],
      [
        { group_name: "SEP-Viewers", target_org_id: "p", role: "viewer" },
        { group_name: "SEP-Admins", target_org_id: "p", role: "admin" },
        { group_name: "SEP-Viewers", target_org_id: "c", role: "viewer" },
        { group_name: "Other", target_org_id: "x", role: "admin" },
      ],
    );
    expect(Object.fromEntries(d)).toEqual({ p: "admin", c: "viewer" });
  });
  it("never touches manual memberships and removes SSO ones no longer granted", () => {
    const plan = planSync(
      [
        { org_id: "manual", role: "viewer", source: "manual" },
        { org_id: "old", role: "admin", source: "sso" },
        { org_id: "same", role: "viewer", source: "sso" },
        { org_id: "chg", role: "viewer", source: "sso" },
      ],
      new Map([
        ["manual", "admin"],
        ["same", "viewer"],
        ["chg", "operator"],
        ["new", "auditor"],
      ] as const),
    );
    expect(plan.upserts).toEqual([
      { org_id: "chg", role: "operator" },
      { org_id: "new", role: "auditor" },
    ]);
    expect(plan.removals).toEqual(["old"]);
  });
});
