import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

// Scheduled: rotates active keys whose rotation period has elapsed (live orgs via SEP API).
export const Route = createFileRoute("/api/public/jobs/rotate-keys")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { rotationState } = await import("@/lib/security-rules");
        const { data: keys } = await supabaseAdmin
          .from("sep_keys")
          .select(
            "id, org_id, module, display_name, version_count, rotation_days, rotated_at, created_at, status, organizations(api_mode, sep_tenant_id, status)",
          )
          .not("rotation_days", "is", null)
          .eq("status", "active")
          .limit(1000);
        let rotated = 0;
        const failures: string[] = [];
        for (const k of (keys ?? []) as any[]) {
          if (!rotationState(k).due || k.organizations?.status === "suspended") continue;
          try {
            if (k.organizations?.api_mode === "live") {
              const { sepFetch } = await import("@/lib/sep-live.server");
              await sepFetch(
                `/api/v1/${k.organizations.sep_tenant_id}/admin/${k.module}/keys/${k.id}/versions`,
                { method: "POST", body: {} },
              );
            }
            const now = new Date().toISOString();
            await supabaseAdmin
              .from("sep_keys")
              .update({ version_count: k.version_count + 1, rotated_at: now, updated_at: now })
              .eq("id", k.id);
            await supabaseAdmin.from("audit_log").insert({
              org_id: k.org_id,
              actor_id: null,
              actor_email: "system",
              action: "key.rotate.scheduled",
              details: { key: k.display_name },
            });
            rotated++;
          } catch (e) {
            failures.push(k.id);
            console.error("rotate failed", k.id, e);
          }
        }
        return Response.json({ rotated, failures: failures.length });
      },
    },
  },
});
