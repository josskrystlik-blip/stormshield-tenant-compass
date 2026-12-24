import { afterEach, describe, expect, it, vi } from "vitest";
import { isSafeHttpsUrl } from "@/lib/siem.server";
import { kmaasCreateKeyVersion } from "@/lib/sep-live.server";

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
