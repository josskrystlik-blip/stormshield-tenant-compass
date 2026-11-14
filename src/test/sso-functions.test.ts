import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ context: {} as any, admin: {} as any }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (v: any) => v;
    const chain: any = {
      middleware: () => chain,
      inputValidator: (fn: any) => {
        validate = fn;
        return chain;
      },
      handler:
        (fn: any) =>
        async (arg: any = {}) =>
          fn({ data: validate(arg.data), context: state.context }),
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: state.admin }));

import { saveSsoConnection, saveSsoMapping, syncSsoMemberships } from "@/lib/sso.functions";

function q(result: any) {
  const o: any = { then: (r: any, j: any) => Promise.resolve(result).then(r, j) };
  for (const m of [
    "select",
    "insert",
    "upsert",
    "update",
    "delete",
    "eq",
    "in",
    "single",
    "maybeSingle",
    "order",
  ])
    o[m] = vi.fn(() => o);
  return o;
}

describe("SSO server functions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("refuses non-admins configuring SSO", async () => {
    state.context = {
      userId: "u",
      claims: {},
      supabase: { rpc: vi.fn(async () => ({ data: false })), from: vi.fn() },
    };
    await expect(
      saveSsoConnection({
        data: { orgId: "p", provider: "okta", domain: "acme.com", enabled: true },
      }),
    ).rejects.toThrow("Forbidden");
    expect(state.context.supabase.from).not.toHaveBeenCalled();
  });

  it("refuses a public email domain before any write", async () => {
    state.context = {
      userId: "u",
      claims: {},
      supabase: { rpc: vi.fn(async () => ({ data: true })), from: vi.fn() },
    };
    await expect(
      saveSsoConnection({
        data: { orgId: "p", provider: "microsoft", domain: "gmail.com", enabled: true },
      }),
    ).rejects.toThrow();
    expect(state.context.supabase.from).not.toHaveBeenCalled();
  });

  it("requires admin rights on the target organization of a mapping", async () => {
    const rpc = vi.fn(async (_n: string, a: any) => ({ data: a._org === "p" }));
    state.context = { userId: "u", claims: {}, supabase: { rpc, from: vi.fn() } };
    await expect(
      saveSsoMapping({
        data: { orgId: "p", connectionId: "c", group: "G", targetOrgId: "other", role: "admin" },
      }),
    ).rejects.toThrow("Forbidden");
  });

  it("grants roles from groups and removes stale SSO memberships at sign-in", async () => {
    const memberships = q({ data: [{ org_id: "old", role: "viewer", source: "sso" }] });
    const tables: Record<string, any> = {
      sso_connections: q({ data: { id: "c", org_id: "p", provider: "okta" } }),
      sso_group_mappings: q({
        data: [{ group_name: "SEP-Admins", target_org_id: "cust", role: "admin" }],
      }),
      memberships,
      audit_log: q({ data: null }),
    };
    Object.assign(state.admin, {
      auth: {
        admin: {
          getUserById: vi.fn(async () => ({
            data: {
              user: {
                id: "u",
                email: "jo@acme.com",
                app_metadata: { provider: "custom:app-oidc" },
                user_metadata: { custom_claims: { groups: ["SEP-Admins"] } },
                identities: [],
              },
            },
          })),
        },
      },
      from: vi.fn((t: string) => tables[t]),
    });
    state.context = { userId: "u", claims: {}, supabase: {} };
    const r = await syncSsoMemberships();
    expect(r).toEqual({ linked: true, groups: 1, memberships: 1 });
    expect(memberships.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ org_id: "cust", role: "admin", source: "sso" }),
      { onConflict: "user_id,org_id" },
    );
    expect(memberships.in).toHaveBeenCalledWith("org_id", ["old"]);
  });

  it("ignores a provider that does not match the domain's connection", async () => {
    const tables: Record<string, any> = {
      sso_connections: q({ data: { id: "c", org_id: "p", provider: "microsoft" } }),
      memberships: q({ data: [] }),
    };
    Object.assign(state.admin, {
      auth: {
        admin: {
          getUserById: vi.fn(async () => ({
            data: {
              user: {
                id: "u",
                email: "jo@acme.com",
                app_metadata: { provider: "custom:app-oidc" },
                user_metadata: {},
                identities: [],
              },
            },
          })),
        },
      },
      from: vi.fn((t: string) => tables[t]),
    });
    expect(await syncSsoMemberships()).toEqual({ linked: false });
    expect(tables["memberships"].upsert).not.toHaveBeenCalled();
  });
});
