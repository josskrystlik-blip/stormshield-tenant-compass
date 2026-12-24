import { createFileRoute } from "@tanstack/react-router";

// Collector endpoint: set as `export_url` in the SEP logs module config.
// Auth: Bearer <ingest_token> or Basic <any>:<ingest_token>.
export const Route = createFileRoute("/api/public/logs/ingest/$orgId")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const { ingestLogsPg } = await import("@/lib/log-ingest-pg.server");
        return ingestLogsPg(request, params.orgId);
      },
    },
  },
});
