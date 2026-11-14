import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  context: {} as any,
  admin: {} as any,
  sepFetch: vi.fn(),
  forward: vi.fn(),
}));
// Exercise the actual validators and handlers; transport/session verification and RLS are NOT simulated here.
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (value: any) => value;
    const chain = {
      middleware: () => chain,
      inputValidator: (fn: typeof validate) => {
        validate = fn;
        return chain;
      },
      handler:
        (fn: any) =>
        async ({ data }: any) =>
          fn({ data: validate(data), context: state.context }),
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: state.admin }));
vi.mock("@/lib/sep-live.server", () => ({ sepFetch: state.sepFetch }));
vi.mock("@/lib/siem.server", () => ({ forwardToSiem: state.forward }));

import {
  createOrganization,
  inviteUser,
  createKey,
  updateKey,
  saveModuleConfig,
  testSiemDestination,
  manageTestTenant,
  setKeyRotation,
  exportAuditToSiem,
} from "@/lib/sep.functions";

function table(result: any = { data: null, error: null }) {
  const q: any = {
    then: (resolve: any, reject: any) => Promise.resolve(result).then(resolve, reject),
  };
  for (const method of ["select", "insert", "upsert", "update", "eq", "single"])
    q[method] = vi.fn(() => q);
  return q;
}

let tables: Record<
  | "organizations"
  | "module_configs"
  | "invitations"
  | "audit_log"
  | "sep_keys"
  | "siem_destinations",
  any
>;
const orgInput = {
  parentId: "parent",
  name: " Customer ",
  kind: "customer" as const,
  adminEmail: "admin@example.com",
  isTest: false,
  apiMode: "mock" as "mock" | "live",
  origin: "https://console.example.com",
};
const keyInput = {
  orgId: "org",
  module: "kas",
  displayName: "Primary",
  algorithm: "RSA-OAEP",
  length: 4096,
  usages: ["encrypt", "decrypt"],
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.useRealTimers();
  tables = {
    organizations: table({
      data: {
        id: "org",
        name: "Customer",
        kind: "customer",
        api_mode: "mock",
        sep_tenant_id: "sep-tenant",
      },
      error: null,
    }),
    module_configs: table(),
    invitations: table(),
    audit_log: table(),
    sep_keys: table({
      data: { id: "key", module: "kas", display_name: "Primary", version_count: 3 },
      error: null,
    }),
    siem_destinations: table({
      data: { id: "dest", org_id: "org", endpoint: "https://siem.example.com" },
      error: null,
    }),
  };
  state.context = {
    userId: "actor",
    claims: { email: "actor@example.com" },
    supabase: {
      from: vi.fn((name: keyof typeof tables) => tables[name]),
      rpc: vi.fn().mockResolvedValue({ data: true }),
    },
  };
  Object.assign(state.admin, {
    from: vi.fn(() => table()),
    auth: {
      admin: {
        listUsers: vi.fn().mockResolvedValue({ data: { users: [] } }),
        inviteUserByEmail: vi.fn().mockResolvedValue({ error: null }),
      },
    },
  });
  state.sepFetch.mockResolvedValue({ tenant_id: "live-tenant" });
  state.forward.mockResolvedValue("ok");
});

describe("Organizations and test tenants (mocked persistence)", () => {
  it("creates a mock customer, initializes KAS/DKE/logs, invites its admin and audits its parent", async () => {
    expect(await createOrganization({ data: orgInput })).toEqual({ id: "org" });
    expect(tables.organizations.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Customer",
        parent_id: "parent",
        expires_at: null,
        contact_email: "admin@example.com",
      }),
    );
    expect(tables.module_configs.insert).toHaveBeenCalledWith([
      { org_id: "org", module: "kas", config: { enable: false } },
      { org_id: "org", module: "dke", config: { enable: false } },
      {
        org_id: "org",
        module: "logs",
        config: {
          enable: true,
          export_url: "https://console.example.com/api/public/logs/ingest/org",
        },
      },
    ]);
    expect(tables.invitations.insert).toHaveBeenCalledWith(
      expect.objectContaining({ role: "admin", org_id: "org" }),
    );
    expect(tables.audit_log.insert).toHaveBeenCalledWith(
      expect.objectContaining({ org_id: "parent", actor_id: "actor", action: "org.create" }),
    );
    expect(state.sepFetch).not.toHaveBeenCalled();
  });
  it.each([
    [undefined, "2026-12-13T00:00:00.000Z"],
    [7, "2026-11-20T00:00:00.000Z"],
  ])("calculates test expiry for %s days", async (expiresDays, expected) => {
    vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-11-13T00:00:00Z"));
    await createOrganization({
      data: { ...orgInput, isTest: true, ...(expiresDays === undefined ? {} : { expiresDays }) },
    });
    expect(tables.organizations.insert).toHaveBeenCalledWith(
      expect.objectContaining({ is_test: true, expires_at: expected }),
    );
    vi.restoreAllMocks();
  });
  it("creates a partner without customer modules or SEP provisioning", async () => {
    await createOrganization({ data: { ...orgInput, kind: "partner", apiMode: "live" } });
    expect(tables.organizations.insert).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "partner", sep_tenant_id: null }),
    );
    expect(tables.module_configs.insert).not.toHaveBeenCalled();
    expect(state.sepFetch).not.toHaveBeenCalled();
  });
  it("provisions a live customer and its SEP administrator before storing the mirror", async () => {
    await createOrganization({ data: { ...orgInput, apiMode: "live" } });
    expect(state.sepFetch).toHaveBeenNthCalledWith(1, "/api/v1/platform-admin/tenants", {
      method: "POST",
      body: { display_name: " Customer " },
    });
    expect(state.sepFetch).toHaveBeenNthCalledWith(
      2,
      "/api/v1/platform-admin/tenants/live-tenant/admin",
      { method: "POST", body: { email: "admin@example.com" } },
    );
    expect(tables.organizations.insert).toHaveBeenCalledWith(
      expect.objectContaining({ sep_tenant_id: "live-tenant" }),
    );
  });
  it.each([{ name: " " }, { name: "x".repeat(121) }, { adminEmail: "invalid" }])(
    "rejects invalid organization input %j before persistence",
    async (patch) => {
      await expect(createOrganization({ data: { ...orgInput, ...patch } })).rejects.toThrow();
      expect(state.context.supabase.from).not.toHaveBeenCalled();
    },
  );
  it("does not invite or audit when organization persistence fails", async () => {
    tables.organizations = table({ data: null, error: { message: "write rejected" } });
    await expect(createOrganization({ data: orgInput })).rejects.toThrow("write rejected");
    expect(state.admin.auth.admin.inviteUserByEmail).not.toHaveBeenCalled();
    expect(tables.audit_log.insert).not.toHaveBeenCalled();
  });
});

describe("Invitations and explicit authorization", () => {
  it("refuses invitations by non-admins before any privileged lookup", async () => {
    state.context.supabase.rpc.mockResolvedValue({ data: false });
    await expect(
      inviteUser({
        data: { orgId: "org", email: "user@example.com", role: "viewer", origin: orgInput.origin },
      }),
    ).rejects.toThrow("Forbidden");
    expect(state.admin.auth.admin.listUsers).not.toHaveBeenCalled();
  });
  it.each(["admin", "operator", "viewer", "auditor"] as const)(
    "invites with the chosen %s role and password setup URL",
    async (role) => {
      expect(
        await inviteUser({
          data: { orgId: "org", email: "User@EXAMPLE.COM", role, origin: orgInput.origin },
        }),
      ).toEqual({ invited: true });
      expect(tables.invitations.insert).toHaveBeenCalledWith({
        org_id: "org",
        email: "user@example.com",
        role,
        invited_by: "actor",
      });
      expect(state.admin.auth.admin.inviteUserByEmail).toHaveBeenCalledWith("user@example.com", {
        redirectTo: "https://console.example.com/reset-password",
      });
    },
  );
  it("attaches an existing account without sending a new invitation", async () => {
    state.admin.auth.admin.listUsers.mockResolvedValue({
      data: { users: [{ id: "existing", email: "USER@example.com" }] },
    });
    expect(
      await inviteUser({
        data: {
          orgId: "org",
          email: "user@example.com",
          role: "operator",
          origin: orgInput.origin,
        },
      }),
    ).toEqual({ invited: false });
    expect(state.admin.from).toHaveBeenCalledWith("memberships");
    expect(tables.invitations.insert).not.toHaveBeenCalled();
    expect(state.admin.auth.admin.inviteUserByEmail).not.toHaveBeenCalled();
  });
  it("propagates invitation delivery errors instead of returning success", async () => {
    state.admin.auth.admin.inviteUserByEmail.mockResolvedValue({
      error: { message: "mail failed" },
    });
    await expect(
      inviteUser({
        data: { orgId: "org", email: "user@example.com", role: "viewer", origin: orgInput.origin },
      }),
    ).rejects.toThrow("mail failed");
    expect(tables.audit_log.insert).not.toHaveBeenCalled();
  });
});

describe("Keys, module configuration and SEP mirror", () => {
  it("stores mock key parameters and audits without calling SEP", async () => {
    await createKey({ data: keyInput });
    expect(tables.sep_keys.insert).toHaveBeenCalledWith({
      org_id: "org",
      module: "kas",
      display_name: "Primary",
      algorithm: "RSA-OAEP",
      key_length: 4096,
      usages: ["encrypt", "decrypt"],
    });
    expect(tables.audit_log.insert).toHaveBeenCalledWith(
      expect.objectContaining({ action: "key.create" }),
    );
    expect(state.sepFetch).not.toHaveBeenCalled();
  });
  it.each(["rotate", "enable", "disable"] as const)(
    "applies key action %s to the mirror",
    async (action) => {
      await updateKey({ data: { orgId: "org", keyId: "key", action } });
      expect(tables.sep_keys.update).toHaveBeenCalledWith(
        expect.objectContaining(
          action === "rotate"
            ? { version_count: 4 }
            : { status: action === "enable" ? "active" : "disabled" },
        ),
      );
      expect(tables.audit_log.insert).toHaveBeenCalledWith(
        expect.objectContaining({ action: `key.${action}` }),
      );
    },
  );
  it("rejects missing keys without changing anything", async () => {
    tables.sep_keys = table({ data: null, error: null });
    await expect(
      updateKey({ data: { orgId: "org", keyId: "missing", action: "rotate" } }),
    ).rejects.toThrow("Key not found");
    expect(tables.sep_keys.update).not.toHaveBeenCalled();
  });
  it.each(["kas", "dke", "logs"] as const)(
    "persists and audits %s configuration",
    async (module) => {
      await saveModuleConfig({ data: { orgId: "org", module, config: { enable: true } } });
      expect(tables.module_configs.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ org_id: "org", module, config: { enable: true } }),
      );
      expect(tables.audit_log.insert).toHaveBeenCalledWith(
        expect.objectContaining({ action: `conf.${module}` }),
      );
    },
  );
  it("sends live key creation to SEP and updates the mirror", async () => {
    tables.organizations = table({
      data: { api_mode: "live", sep_tenant_id: "sep-tenant" },
      error: null,
    });
    await createKey({ data: keyInput });
    expect(state.sepFetch).toHaveBeenCalledWith("/api/v1/sep-tenant/admin/kas/keys", {
      method: "POST",
      body: {
        display_name: "Primary",
        algorithm: { name: "RSA-OAEP", parameters: { length: 4096 } },
        usages: ["encrypt", "decrypt"],
      },
    });
    expect(tables.sep_keys.insert).toHaveBeenCalledOnce();
  });
  it("refuses key and config changes on a tenant the user cannot manage (e.g. demo)", async () => {
    tables.organizations = table({
      data: { api_mode: "live", sep_tenant_id: "sep-tenant" },
      error: null,
    });
    state.context.supabase.rpc.mockResolvedValue({ data: false });
    await expect(createKey({ data: keyInput })).rejects.toThrow("Forbidden");
    await expect(
      updateKey({ data: { orgId: "org", keyId: "key", action: "rotate" } }),
    ).rejects.toThrow("Forbidden");
    await expect(
      saveModuleConfig({ data: { orgId: "org", module: "kas", config: {} } }),
    ).rejects.toThrow("Forbidden");
    expect(state.sepFetch).not.toHaveBeenCalled();
    expect(tables.sep_keys.insert).not.toHaveBeenCalled();
  });
  it("does not update the mirror after a failed live operation", async () => {
    tables.organizations = table({
      data: { api_mode: "live", sep_tenant_id: "sep-tenant" },
      error: null,
    });
    state.sepFetch.mockRejectedValue(new Error("SEP unavailable"));
    await expect(createKey({ data: keyInput })).rejects.toThrow("SEP unavailable");
    expect(tables.sep_keys.insert).not.toHaveBeenCalled();
  });
});

describe("SIEM connection checks", () => {
  it("refuses unauthorized forwarding", async () => {
    state.context.supabase.rpc.mockResolvedValue({ data: false });
    await expect(testSiemDestination({ data: { destId: "dest" } })).rejects.toThrow("Forbidden");
    expect(state.forward).not.toHaveBeenCalled();
  });
  it("rejects missing destinations", async () => {
    tables.siem_destinations = table({ data: null, error: null });
    await expect(testSiemDestination({ data: { destId: "missing" } })).rejects.toThrow("Not found");
  });
  it.each(["ok", "HTTP 503"])("stores the actual test result %s", async (status) => {
    state.forward.mockResolvedValue(status);
    expect(await testSiemDestination({ data: { destId: "dest" } })).toEqual({ status });
    expect(state.forward).toHaveBeenCalledWith(expect.objectContaining({ id: "dest" }), [
      expect.objectContaining({ org_id: "org", operation: "test", outcome: "success" }),
    ]);
    expect(tables.siem_destinations.update).toHaveBeenCalledWith(
      expect.objectContaining({ last_status: status }),
    );
  });
});
describe("Test tenant lifecycle (mocked persistence)", () => {
  it("converts a test tenant to production", async () => {
    tables.organizations = table({
      data: { id: "org", is_test: true, expires_at: "2026-11-01T00:00:00Z", parent_id: "parent" },
      error: null,
    });
    expect(await manageTestTenant({ data: { orgId: "org", action: "convert" } })).toEqual({
      is_test: false,
      expires_at: null,
      status: "active",
    });
    expect(tables.audit_log.insert).toHaveBeenCalledWith(
      expect.objectContaining({ org_id: "parent", action: "org.convert" }),
    );
  });
  it("refuses non-admins", async () => {
    state.context.supabase.rpc.mockResolvedValue({ data: false });
    await expect(manageTestTenant({ data: { orgId: "org", action: "extend" } })).rejects.toThrow(
      "Forbidden",
    );
  });
  it("refuses production tenants", async () => {
    tables.organizations = table({
      data: { id: "org", is_test: false, expires_at: null, parent_id: "parent" },
      error: null,
    });
    await expect(manageTestTenant({ data: { orgId: "org", action: "extend" } })).rejects.toThrow(
      "Not a test tenant",
    );
  });
});

describe("Key rotation policy and audit export (mocked persistence)", () => {
  it("rejects rotation periods outside 7–730 days", async () => {
    await expect(setKeyRotation({ data: { orgId: "org", keyId: "key", days: 3 } })).rejects.toThrow(
      "Invalid rotation period",
    );
  });
  it("saves a 90-day rotation policy and audits it", async () => {
    await setKeyRotation({ data: { orgId: "org", keyId: "key", days: 90 } });
    expect(tables.sep_keys.update).toHaveBeenCalledWith({ rotation_days: 90 });
    expect(tables.audit_log.insert).toHaveBeenCalledWith(
      expect.objectContaining({ action: "key.rotation_policy" }),
    );
  });
  it("refuses audit export for non-admins", async () => {
    state.context.supabase.rpc.mockResolvedValue({ data: false });
    await expect(exportAuditToSiem({ data: { orgId: "org", sinceDays: 30 } })).rejects.toThrow(
      "Forbidden",
    );
  });
});
