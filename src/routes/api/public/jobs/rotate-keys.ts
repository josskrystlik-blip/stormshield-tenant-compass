import { createHash, timingSafeEqual } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";
import { and, eq, isNotNull } from "drizzle-orm";

async function authenticateJob(request: Request): Promise<Response | null> {
  const currentSecret = process.env["CRON_SECRET"] || process.env["LOVABLE_CRON_SECRET"];
  const previousSecret = process.env["LOVABLE_CRON_SECRET_PREVIOUS"];

  if (!currentSecret) {
    return new Response("Server configuration error", { status: 500 });
  }

  const match = /^Bearer ([^\s,]+)$/.exec(request.headers.get("authorization") ?? "");
  const token = match?.[1];
  if (!token) {
    return new Response("Unauthorized", { status: 401 });
  }

  const digest = (value: string) => createHash("sha256").update(value, "utf8").digest();
  const providedDigest = digest(token);
  const currentMatches = timingSafeEqual(providedDigest, digest(currentSecret));
  const previousMatches = timingSafeEqual(providedDigest, digest(previousSecret ?? currentSecret));

  if (!currentMatches && !previousMatches) {
    return new Response("Unauthorized", { status: 401 });
  }

  return null;
}

// Scheduled: rotates active keys whose rotation period has elapsed (live orgs via SEP API).
export const Route = createFileRoute("/api/public/jobs/rotate-keys")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateJob(request);
        if (authFailure) return authFailure;

        const { db } = await import("@/db/index.ts");
        const { auditLog, organizations, sepKeys } = await import("@/db/schema.ts");
        const { rotationState } = await import("@/lib/security-rules");
        const { kmaasCreateKeyVersion } = await import("@/lib/sep-live.server");

        let rows: {
          key: typeof sepKeys.$inferSelect;
          org: typeof organizations.$inferSelect;
        }[];
        try {
          rows = await db
            .select({ key: sepKeys, org: organizations })
            .from(sepKeys)
            .innerJoin(organizations, eq(sepKeys.orgId, organizations.id))
            .where(and(isNotNull(sepKeys.rotationDays), eq(sepKeys.status, "active")))
            .limit(1000);
        } catch (error) {
          console.error("[RotateKeys] query failed:", error);
          return Response.json({ error: "Database unavailable" }, { status: 503 });
        }

        let rotated = 0;
        let failures = 0;
        for (const { key: k, org } of rows) {
          const state = rotationState({
            rotation_days: k.rotationDays,
            rotated_at: k.rotatedAt ? k.rotatedAt.toISOString() : null,
            created_at: k.createdAt.toISOString(),
            status: k.status,
          });
          if (!state.due || org.status === "suspended") continue;

          try {
            if (
              org.apiMode === "live" &&
              org.sepTenantId &&
              ["kas", "dke", "crypto", "kacls"].includes(k.module)
            ) {
              await kmaasCreateKeyVersion(
                org.sepTenantId,
                k.module as "kas" | "dke" | "crypto" | "kacls",
                k.id,
              );
            }
            const now = new Date();
            await db
              .update(sepKeys)
              .set({
                versionCount: k.versionCount + 1,
                rotatedAt: now,
                updatedAt: now,
              })
              .where(eq(sepKeys.id, k.id));
            await db.insert(auditLog).values({
              orgId: k.orgId,
              actorId: null,
              actorEmail: "system",
              action: "key.rotate.scheduled",
              details: { key: k.displayName },
            });
            rotated++;
          } catch (error) {
            failures++;
            console.error("[RotateKeys] rotate failed:", k.id, error);
          }
        }

        return Response.json({ rotated, failures });
      },
    },
  },
});
