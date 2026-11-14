import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: state.from } }));
import { QueryClient } from "@tanstack/react-query";
import { usageQuery } from "@/lib/queries";

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-11-13T00:00:00Z"));
});
afterEach(() => vi.restoreAllMocks());

describe("Consumption retrieval", () => {
  it("selects exactly one UTC day, excluding the next midnight", async () => {
    const q: any = {};
    for (const method of ["select", "in", "gte", "lt", "order"]) q[method] = vi.fn(() => q);
    q.range = vi.fn().mockResolvedValue({ data: [] });
    state.from.mockReturnValue(q);
    const client = new QueryClient();
    await client.fetchQuery(usageQuery(["tenant"], "2026-11-12"));
    expect(q.gte).toHaveBeenCalledWith("bucket", "2026-11-12T00:00:00.000Z");
    expect(q.lt).toHaveBeenCalledWith("bucket", "2026-11-13T00:00:00.000Z");
    client.clear();
  });
  it("filters the requested tenants over the last thirty days and retrieves all pages", async () => {
    const event = {
      org_id: "org",
      operation: "encrypt",
      outcome: "success",
      occurred_at: "2026-11-12T00:00:00Z",
      module: "kas",
    };
    const q: any = {};
    for (const method of ["select", "in", "gte", "lt", "order"]) q[method] = vi.fn(() => q);
    q.range = vi
      .fn()
      .mockResolvedValueOnce({ data: Array.from({ length: 1000 }, () => event) })
      .mockResolvedValueOnce({ data: [event] });
    state.from.mockReturnValue(q);
    const client = new QueryClient();
    const result = await client.fetchQuery(usageQuery(["org", "child"]));
    expect(result).toHaveLength(1001);
    expect(q.in).toHaveBeenCalledWith("org_id", ["org", "child"]);
    expect(q.gte).toHaveBeenCalledWith("bucket", "2026-10-14T00:00:00.000Z");
    expect(q.range.mock.calls).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
    client.clear();
  });
  it("retrieves more than twenty thousand counters without truncation", async () => {
    const q: any = {};
    for (const method of ["select", "in", "gte", "lt", "order"]) q[method] = vi.fn(() => q);
    q.range = vi.fn().mockImplementation((from: number) =>
      Promise.resolve({
        data: from < 21000 ? Array.from({ length: 1000 }, () => ({ org_id: "org" })) : [],
      }),
    );
    state.from.mockReturnValue(q);
    const client = new QueryClient();
    expect(await client.fetchQuery(usageQuery(["org"]))).toHaveLength(21000);
    expect(q.range).toHaveBeenCalledTimes(22);
    client.clear();
  });
});
