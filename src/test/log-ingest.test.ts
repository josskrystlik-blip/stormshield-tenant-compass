import { beforeEach, describe, expect, it, vi } from "vitest";
import { ingestLogs } from "@/lib/log-ingest.server";
const state = vi.hoisted(() => ({ forward: vi.fn() }));
vi.mock("@/lib/siem.server", () => ({ forwardToSiem: state.forward }));
const orgId = "00000000-0000-4000-8000-000000000001";
const log = {
  log_version: 2,
  timestamp: "2026-11-13T10:00:00Z",
  kind: "domain",
  category: "kas",
  action: "encrypt",
  severity: "info",
  tenant_id: "sep-tenant",
  correlation_id: "request",
};
function fixture({
  token = "test-token",
  status = "active",
  statsError = false,
  dests = [] as any[],
} = {}) {
  const tables: string[] = [];
  const update = vi.fn();
  const db: any = {
    rpc: vi.fn().mockResolvedValue({ data: 1, error: statsError ? { message: "failed" } : null }),
    from: vi.fn((table: string) => {
      tables.push(table);
      const q: any = {};
      for (const m of ["select", "eq"]) q[m] = vi.fn(() => q);
      q.maybeSingle = vi.fn().mockResolvedValue({
        data: { id: orgId, ingest_token: token, status, sep_tenant_id: "sep-tenant" },
      });
      q.then = (resolve: any) => resolve({ data: dests, error: null });
      q.update = update.mockImplementation(() => ({
        eq: vi.fn().mockResolvedValue({ error: null }),
      }));
      return q;
    }),
  };
  return { db, tables, update };
}
const request = (payload: unknown = [log], auth = `Basic ${btoa("collector:test-token")}`) =>
  new Request("http://localhost/ingest", {
    method: "POST",
    headers: { authorization: auth },
    body: JSON.stringify(payload),
  });
beforeEach(() => {
  vi.clearAllMocks();
  state.forward.mockResolvedValue("ok");
});
describe("Collector", () => {
  it("stores counters only and forwards unchanged raw logs to SIEM", async () => {
    const f = fixture({
      dests: [{ id: "dest", format: "json", kind: "webhook", endpoint: "https://siem.example" }],
    });
    const result = await ingestLogs(request(), orgId, f.db);
    expect(result.status).toBe(200);
    expect(f.tables).not.toContain("usage_events");
    expect(f.db.rpc).toHaveBeenCalledWith(
      "record_usage_counters",
      expect.objectContaining({
        _org: orgId,
        _events: [expect.objectContaining({ module: "kas", operation: "encrypt" })],
      }),
    );
    const data = f.db.rpc.mock.calls[0][1]._events;
    expect(JSON.stringify(data)).not.toContain("correlation_id");
    expect(state.forward.mock.calls[0]?.[1]).toEqual([log]);
  });
  it("rejects wrong tokens without any counter write", async () => {
    const f = fixture();
    expect((await ingestLogs(request([log], "Bearer wrong"), orgId, f.db)).status).toBe(401);
    expect(f.db.rpc).not.toHaveBeenCalled();
  });
  it("rejects suspended tenants", async () => {
    const f = fixture({ status: "suspended" });
    expect((await ingestLogs(request(), orgId, f.db)).status).toBe(403);
    expect(f.db.rpc).not.toHaveBeenCalled();
  });
  it("rejects cross-tenant logs atomically", async () => {
    const f = fixture();
    expect(
      (await ingestLogs(request([log, { ...log, tenant_id: "other" }]), orgId, f.db)).status,
    ).toBe(400);
    expect(f.db.rpc).not.toHaveBeenCalled();
  });
  it("returns 503 rather than acknowledging failed statistics", async () => {
    const f = fixture({ statsError: true });
    expect((await ingestLogs(request(), orgId, f.db)).status).toBe(503);
    expect(state.forward).not.toHaveBeenCalled();
  });
  it("returns 502 on failed SIEM delivery while preserving counted stats", async () => {
    state.forward.mockResolvedValue("HTTP 503");
    const f = fixture({ dests: [{ id: "dest", format: "json" }] });
    expect((await ingestLogs(request(), orgId, f.db)).status).toBe(502);
    expect(f.update).toHaveBeenCalledWith(expect.objectContaining({ last_status: "HTTP 503" }));
  });
  it("does not truncate oversized batches", async () => {
    const f = fixture();
    expect(
      (await ingestLogs(request(Array.from({ length: 5001 }, () => log)), orgId, f.db)).status,
    ).toBe(400);
    expect(f.db.rpc).not.toHaveBeenCalled();
  });
  it("rejects a payload above 5 MiB", async () => {
    const f = fixture();
    expect(
      (await ingestLogs(request({ ...log, extra: "x".repeat(5 * 1024 * 1024) }), orgId, f.db))
        .status,
    ).toBe(413);
    expect(f.db.rpc).not.toHaveBeenCalled();
  });
});
