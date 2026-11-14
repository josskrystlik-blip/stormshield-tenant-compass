import { afterEach, describe, expect, it, vi } from "vitest";
import { sepFetch } from "@/lib/sep-live.server";
import { forwardToSiem } from "@/lib/siem.server";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
const event = {
  org_id: "org",
  operation: "encrypt",
  outcome: "success",
  occurred_at: "2026-11-13T12:00:00Z",
};

describe("SEP HTTP contract (no real credentials)", () => {
  it.each(["SEP_API_URL", "SEP_API_KEY_NAME", "SEP_API_KEY_VALUE"])(
    "refuses requests without %s",
    async (missing) => {
      vi.stubEnv("SEP_API_URL", "https://sep.example.com");
      vi.stubEnv("SEP_API_KEY_NAME", "test-name");
      vi.stubEnv("SEP_API_KEY_VALUE", "test-value");
      vi.stubEnv(missing, "");
      const fetch = vi.fn();
      vi.stubGlobal("fetch", fetch);
      await expect(sepFetch("/api/v1/test")).rejects.toThrow("Live API not configured");
      expect(fetch).not.toHaveBeenCalled();
    },
  );
  it("sends Basic credentials and JSON to the configured API", async () => {
    vi.stubEnv("SEP_API_URL", "https://sep.example.com/");
    vi.stubEnv("SEP_API_KEY_NAME", "test-name");
    vi.stubEnv("SEP_API_KEY_VALUE", "test-value");
    const fetch = vi.fn().mockResolvedValue(new Response('{"tenant_id":"tenant"}'));
    vi.stubGlobal("fetch", fetch);
    expect(
      await sepFetch("/api/v1/platform-admin/tenants", {
        method: "POST",
        body: { display_name: "Customer" },
      }),
    ).toEqual({ tenant_id: "tenant" });
    expect(fetch).toHaveBeenCalledWith(
      "https://sep.example.com/api/v1/platform-admin/tenants",
      expect.objectContaining({
        method: "POST",
        body: '{"display_name":"Customer"}',
        headers: {
          authorization: `Basic ${btoa("test-name:test-value")}`,
          "content-type": "application/json",
        },
      }),
    );
  });
  it("propagates SEP errors with their HTTP status", async () => {
    vi.stubEnv("SEP_API_URL", "https://sep.example.com");
    vi.stubEnv("SEP_API_KEY_NAME", "test-name");
    vi.stubEnv("SEP_API_KEY_VALUE", "test-value");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("denied", { status: 403 })));
    await expect(sepFetch("/api/v1/test")).rejects.toThrow("SEP API 403: denied");
  });
});

describe("SIEM payloads and failures", () => {
  it("forwards webhook JSON", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response());
    vi.stubGlobal("fetch", fetch);
    expect(
      await forwardToSiem(
        { kind: "webhook", endpoint: "https://siem.example.com", format: "json" },
        [event],
      ),
    ).toBe("ok");
    expect(fetch).toHaveBeenCalledWith(
      "https://siem.example.com",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify([event]),
        headers: { "content-type": "application/json" },
      }),
    );
  });
  it("formats Splunk HEC events as newline-delimited objects", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response());
    vi.stubGlobal("fetch", fetch);
    await forwardToSiem(
      { kind: "splunk_hec", endpoint: "https://siem.example.com", format: "json" },
      [event, event],
    );
    const row = JSON.stringify({ event, sourcetype: "stormshield:sep" });
    expect(fetch.mock.calls[0]?.[1].body).toBe(`${row}\n${row}`);
  });
  it("uses severity 7 for CEF failures and 3 for successful operations", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response());
    vi.stubGlobal("fetch", fetch);
    await forwardToSiem({ kind: "webhook", endpoint: "https://siem.example.com", format: "cef" }, [
      event,
      { ...event, outcome: "failure" },
    ]);
    expect(fetch.mock.calls[0]?.[1].body).toBe(
      "CEF:0|Stormshield|SEP|1.0|encrypt|encrypt|3|rt=2026-11-13T12:00:00Z outcome=success cs1=org\nCEF:0|Stormshield|SEP|1.0|encrypt|encrypt|7|rt=2026-11-13T12:00:00Z outcome=failure cs1=org",
    );
  });
  it("returns destination HTTP failures", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 503 })));
    expect(
      await forwardToSiem(
        { kind: "webhook", endpoint: "https://siem.example.com", format: "json" },
        [event],
      ),
    ).toBe("HTTP 503");
  });
  it("returns network errors rather than a false success", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network unavailable")));
    expect(
      await forwardToSiem(
        { kind: "webhook", endpoint: "https://siem.example.com", format: "json" },
        [event],
      ),
    ).toBe("network unavailable");
  });
});
