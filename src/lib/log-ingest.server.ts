import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { MAX_LOG_BYTES, normalizeLogBatch, parseLogBatch } from "@/lib/log-statistics";
import { forwardToSiem } from "@/lib/siem.server";

export async function ingestLogs(request: Request, orgId: string, db: SupabaseClient<Database>) {
  const auth = request.headers.get("authorization") ?? "";
  let token = "";
  if (auth.startsWith("Bearer ")) token = auth.slice(7);
  else if (auth.startsWith("Basic ")) {
    try {
      token = atob(auth.slice(6)).split(":").slice(1).join(":");
    } catch {
      /* invalid */
    }
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orgId) || !token)
    return new Response("Unauthorized", { status: 401 });
  const { data: org, error: orgError } = await db
    .from("organizations")
    .select("id, ingest_token, status, sep_tenant_id")
    .eq("id", orgId)
    .maybeSingle();
  if (orgError) return new Response("Collector unavailable", { status: 503 });
  if (!org || org.ingest_token !== token) return new Response("Unauthorized", { status: 401 });
  if (org.status !== "active") return new Response("Tenant inactive", { status: 403 });
  if (Number(request.headers.get("content-length")) > MAX_LOG_BYTES)
    return new Response("Payload too large", { status: 413 });
  const reader = request.body?.getReader();
  if (!reader) return new Response("Empty payload", { status: 400 });
  let bytes = 0;
  let text = "";
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_LOG_BYTES) {
        await reader.cancel();
        return new Response("Payload too large", { status: 413 });
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } catch {
    return new Response("Invalid body", { status: 400 });
  }
  let items: Record<string, unknown>[];
  let events;
  try {
    items = parseLogBatch(text);
    events = await normalizeLogBatch(items, org.sep_tenant_id ?? org.id);
  } catch {
    return new Response("Invalid logs or tenant mismatch", { status: 400 });
  }
  // Discover destinations before committing counters, so a read failure is retryable.
  const { data: destinations, error: destError } = await db
    .from("siem_destinations")
    .select("*")
    .eq("org_id", org.id)
    .eq("enabled", true);
  if (destError) return new Response("Collector unavailable", { status: 503 });
  const { data: counted, error } = await db.rpc("record_usage_counters", {
    _org: org.id,
    _token: token,
    _events: events as unknown as Json,
  });
  if (error) return new Response("Statistics unavailable", { status: 503 });
  let failed = 0;
  let delivered = 0;
  // At most six outbound connections; raw logs exist only within this request.
  const dests = destinations ?? [];
  for (let start = 0; start < dests.length; start += 6) {
    await Promise.all(
      dests.slice(start, start + 6).map(async (dest) => {
        const payload =
          dest.format === "cef"
            ? items.map((log, i) => ({
                ...log,
                org_id: org.id,
                operation: events[i]?.operation,
                outcome: events[i]?.outcome,
                occurred_at: events[i]?.occurred_at,
              }))
            : items;
        const status = await forwardToSiem(dest, payload);
        if (status === "ok") delivered++;
        else failed++;
        const { error: saveError } = await db
          .from("siem_destinations")
          .update({ last_status: status, last_sent_at: new Date().toISOString() })
          .eq("id", dest.id);
        if (saveError) failed++;
      }),
    );
  }
  return Response.json(
    {
      received: items.length,
      counted: counted ?? 0,
      destinations: dests.length,
      delivered,
      failed,
    },
    { status: failed ? 502 : 200 },
  );
}
