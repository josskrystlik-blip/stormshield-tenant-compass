import { createFileRoute } from "@tanstack/react-router";

// Collector endpoint: set as `export_url` in the SEP logs module config.
// Auth: Bearer <ingest_token> or Basic <any>:<ingest_token>.
export const Route = createFileRoute("/api/public/logs/ingest/$orgId")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const auth = request.headers.get("authorization") ?? "";
        let token = "";
        if (auth.startsWith("Bearer ")) token = auth.slice(7);
        else if (auth.startsWith("Basic ")) {
          try {
            token = atob(auth.slice(6)).split(":").slice(1).join(":");
          } catch {
            /* ignore */
          }
        }
        if (!/^[0-9a-f-]{36}$/.test(params.orgId) || !token)
          return new Response("Unauthorized", { status: 401 });
        const { data: org } = await supabaseAdmin
          .from("organizations")
          .select("id, ingest_token, status")
          .eq("id", params.orgId)
          .maybeSingle();
        if (!org || org.ingest_token !== token)
          return new Response("Unauthorized", { status: 401 });
        if (org.status === "suspended") return new Response("Tenant suspended", { status: 403 });

        let payload: unknown;
        try {
          payload = await request.json();
        } catch {
          return new Response("Bad JSON", { status: 400 });
        }
        const items = (Array.isArray(payload) ? payload : [payload]).slice(0, 5000) as any[];
        const rows = items.map((l) => ({
          org_id: org.id,
          operation: String(l.operation ?? l.action ?? l.event ?? "unknown").slice(0, 64),
          module: l.module ? String(l.module).slice(0, 32) : null,
          key_id:
            typeof l.key_id === "string" && /^[0-9a-f-]{36}$/.test(l.key_id) ? l.key_id : null,
          outcome:
            l.outcome === "failure" || l.status === "error" || (l.code && Number(l.code) >= 400)
              ? "failure"
              : "success",
          raw: l,
          occurred_at: l.timestamp ?? l.occurred_at ?? new Date().toISOString(),
        }));
        if (rows.length) await supabaseAdmin.from("usage_events").insert(rows);

        const { data: dests } = await supabaseAdmin
          .from("siem_destinations")
          .select("*")
          .eq("org_id", org.id)
          .eq("enabled", true);
        if (dests?.length) {
          const { forwardToSiem } = await import("@/lib/siem.server");
          await Promise.all(
            dests.map(async (d) => {
              const status = await forwardToSiem(
                d,
                rows.map(({ raw, ...r }) => ({ ...r, ...raw })),
              );
              await supabaseAdmin
                .from("siem_destinations")
                .update({ last_status: status, last_sent_at: new Date().toISOString() })
                .eq("id", d.id);
            }),
          );
        }
        return Response.json({ received: rows.length });
      },
    },
  },
});
