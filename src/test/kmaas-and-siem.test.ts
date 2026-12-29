import { afterEach, describe, expect, it, vi } from "vitest";
import { isSafeHttpsUrl } from "@/lib/siem.server";
import {
  buildKmaasTenantUrl,
  getLiveSepConfigStatus,
  kmaasCreateKeyVersion,
} from "@/lib/sep-live.server";

describe("isSafeHttpsUrl", () => {
  it("allows public HTTPS endpoints", () => {
    expect(isSafeHttpsUrl("https://splunk.example.com/services/collector")).toBe(true);
    expect(isSafeHttpsUrl("https://hooks.secops.eu:8443/ingest")).toBe(true);
  });

  it("blocks non-HTTPS, credentials, loopback, metadata, private IPs, and internal hosts", () => {
    expect(isSafeHttpsUrl("http://splunk.example.com/collector")).toBe(false);
    expect(isSafeHttpsUrl("https://user:pass@splunk.example.com/collector")).toBe(false);
    expect(isSafeHttpsUrl("https://localhost/hook")).toBe(false);
    expect(isSafeHttpsUrl("https://127.0.0.1/hook")).toBe(false);
    expect(isSafeHttpsUrl("https://[::1]/hook")).toBe(false);
    expect(isSafeHttpsUrl("https://169.254.169.254/latest/meta-data")).toBe(false);
    expect(isSafeHttpsUrl("https://10.0.0.5/hook")).toBe(false);
    expect(isSafeHttpsUrl("https://172.16.1.2/hook")).toBe(false);
    expect(isSafeHttpsUrl("https://192.168.1.10/hook")).toBe(false);
    expect(isSafeHttpsUrl("https://collector.internal/hook")).toBe(false);
    expect(isSafeHttpsUrl("https://printer.local/hook")).toBe(false);
    expect(isSafeHttpsUrl("not-a-url")).toBe(false);
  });
});

describe("kmaasCreateKeyVersion prefix toggle", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("keeps /api/v1 prefix by default", async () => {
    process.env["SEP_API_URL"] = "https://cse.example.com";
    process.env["SEP_API_KEY_NAME"] = "name";
    process.env["SEP_API_KEY_VALUE"] = "value";
    delete process.env["SEP_KEY_VERSION_NO_PREFIX"];

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));

    await kmaasCreateKeyVersion("tenant-1", "kas", "key-42");
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://cse.example.com/api/v1/tenant-1/admin/kas/keys/key-42/versions",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("omits /api/v1 when SEP_KEY_VERSION_NO_PREFIX is true", async () => {
    process.env["SEP_API_URL"] = "https://cse.example.com";
    process.env["SEP_API_KEY_NAME"] = "name";
    process.env["SEP_API_KEY_VALUE"] = "value";
    process.env["SEP_KEY_VERSION_NO_PREFIX"] = "true";

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));

    await kmaasCreateKeyVersion("tenant-1", "dke", "key/42");
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://cse.example.com/tenant-1/admin/dke/keys/key%2F42/versions",
      expect.objectContaining({ method: "POST" }),
    );
  });
});

describe("getLiveSepConfigStatus & buildKmaasTenantUrl", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("sanitizes SEP_API_URL and never leaks credential values", () => {
    process.env["SEP_API_URL"] = "https://secret-user:secret-pass@cse.mysds.io/gw/?token=abc#frag";
    process.env["SEP_API_KEY_NAME"] = "super-secret-name";
    process.env["SEP_API_KEY_VALUE"] = "super-secret-value";
    process.env["SEP_KEY_VERSION_NO_PREFIX"] = "true";

    const status = getLiveSepConfigStatus();
    expect(status).toEqual({
      configured: true,
      apiUrlConfigured: true,
      apiKeyNameConfigured: true,
      apiKeyValueConfigured: true,
      apiBaseUrl: "https://cse.mysds.io/gw",
      keyVersionNoPrefix: true,
      authScheme: "basic",
    });

    const serialized = JSON.stringify(status);
    expect(serialized).not.toContain("secret-user");
    expect(serialized).not.toContain("secret-pass");
    expect(serialized).not.toContain("token=abc");
    expect(serialized).not.toContain("super-secret-name");
    expect(serialized).not.toContain("super-secret-value");
  });

  it("reports missing or invalid configuration accurately", () => {
    process.env["SEP_API_URL"] = "ftp://invalid.example.com";
    process.env["SEP_API_KEY_NAME"] = "   ";
    delete process.env["SEP_API_KEY_VALUE"];
    delete process.env["SEP_KEY_VERSION_NO_PREFIX"];

    expect(getLiveSepConfigStatus()).toEqual({
      configured: false,
      apiUrlConfigured: false,
      apiKeyNameConfigured: false,
      apiKeyValueConfigured: false,
      apiBaseUrl: null,
      keyVersionNoPrefix: false,
      authScheme: "basic",
    });
  });

  it("builds encoded tenant URLs only when both base URL and tenant ID exist", () => {
    expect(buildKmaasTenantUrl("https://cse.mysds.io/", "tenant/alpha")).toBe(
      "https://cse.mysds.io/api/v1/tenant%2Falpha",
    );
    expect(buildKmaasTenantUrl(null, "tenant-1")).toBeNull();
    expect(buildKmaasTenantUrl("https://cse.mysds.io", null)).toBeNull();
    expect(buildKmaasTenantUrl("https://cse.mysds.io", "  ")).toBeNull();
  });
});
