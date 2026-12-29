import { createHash, timingSafeEqual } from "node:crypto";
import { and, eq, lt, sql } from "drizzle-orm";
import { db } from "../db/index.ts";
import { organizations, siemDestinations, usageCounters, usageReceipts } from "../db/schema.ts";
import { MAX_LOG_BYTES, normalizeLogBatch, parseLogBatch } from "./log-statistics.ts";
import { extractClientIpFromLog } from "./geo-origins.ts";
import { resolveCountryFromIp } from "./geo-origins.server.ts";
import { forwardToSiem, isSafeHttpsUrl } from "./siem.server.ts";

const RECEIPT_TTL_MS = 48 * 60 * 60 * 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function tokensEqual(provided: string, expected: string): boolean {
  const digest = (value: string) => createHash("sha256").update(value, "utf8").digest();
  return timingSafeEqual(digest(provided), digest(expected));
}

function extractToken(request: Request): string {
  const auth = request.headers.get("authorization") ?? "";
  if (auth.startsWith("Bearer ")) return auth.slice(7).trim();
  if (auth.startsWith("Basic ")) {
    try {
      return Buffer.from(auth.slice(6).trim(), "base64")
        .toString("utf8")
        .split(":")
        .slice(1)
        .join(":");
    } catch {
      return "";
    }
  }
  return "";
}

function hourBucketUtc(iso: string): Date {
  const d = new Date(iso);
  d.setUTCMinutes(0, 0, 0);
  return d;
}

/**
 * Cloud SQL PostgreSQL collector for Stormshield SEP KMaaS v2 logs.
 * Deduplicates logs and correlated business actions for 48 hours via SHA-256 receipts,
 * atomically increments hourly usage_counters, and forwards raw logs in memory to enabled SIEM destinations.
 */
export async function ingestLogsPg(request: Request, orgId: string): Promise<Response> {
  const token = extractToken(request);
  if (!UUID_RE.test(orgId) || !token) {
    return new Response("Unauthorized", { status: 401 });
  }

  let org: typeof organizations.$inferSelect | undefined;
  try {
    const [row] = await db.select().from(organizations).where(eq(organizations.id, orgId)).limit(1);
    org = row;
  } catch (error) {
    console.error("[LogIngest] org lookup failed:", error);
    return new Response("Collector unavailable", { status: 503 });
  }

  if (!org?.ingestToken || !tokensEqual(token, org.ingestToken)) {
    return new Response("Unauthorized", { status: 401 });
  }
  if (org.status !== "active") {
    return new Response("Tenant inactive", { status: 403 });
  }
  if (Number(request.headers.get("content-length")) > MAX_LOG_BYTES) {
    return new Response("Payload too large", { status: 413 });
  }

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
  let events: Awaited<ReturnType<typeof normalizeLogBatch>>;
  try {
    items = parseLogBatch(text);
    events = await normalizeLogBatch(items, org.sepTenantId ?? org.id);
  } catch {
    return new Response("Invalid logs or tenant mismatch", { status: 400 });
  }

  // Resolve client IPs strictly in memory to ISO country codes; raw IPs are never stored.
  const eventCountries: (string | null)[] = await Promise.all(
    items.map(async (log) => {
      const ip = extractClientIpFromLog(log);
      return ip ? resolveCountryFromIp(ip) : null;
    }),
  );

  // Read enabled destinations before committing counters so transient DB failures remain retryable.
  let dests: (typeof siemDestinations.$inferSelect)[];
  try {
    dests = await db
      .select()
      .from(siemDestinations)
      .where(and(eq(siemDestinations.orgId, org.id), eq(siemDestinations.enabled, true)));
  } catch (error) {
    console.error("[LogIngest] destination lookup failed:", error);
    return new Response("Collector unavailable", { status: 503 });
  }

  let counted = 0;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + RECEIPT_TTL_MS);

  try {
    await db.transaction(async (tx) => {
      await tx
        .delete(usageReceipts)
        .where(and(eq(usageReceipts.orgId, org.id), lt(usageReceipts.expiresAt, now)));

      for (let i = 0; i < events.length; i++) {
        const evt = events[i]!;
        const country = eventCountries[i] ?? null;
        const bucket = hourBucketUtc(evt.occurred_at);
        const insertedLog = await tx
          .insert(usageReceipts)
          .values({
            fingerprint: evt.fingerprint,
            orgId: org.id,
            expiresAt,
          })
          .onConflictDoNothing()
          .returning({ fingerprint: usageReceipts.fingerprint });

        if (insertedLog.length > 0) {
          counted++;
          await tx
            .insert(usageCounters)
            .values({
              orgId: org.id,
              bucket,
              module: evt.module,
              operation: evt.operation,
              outcome: evt.outcome,
              metric: "logs",
              count: 1,
              lastReceivedAt: now,
            })
            .onConflictDoUpdate({
              target: [
                usageCounters.orgId,
                usageCounters.bucket,
                usageCounters.module,
                usageCounters.operation,
                usageCounters.outcome,
                usageCounters.metric,
              ],
              set: {
                count: sql`${usageCounters.count} + 1`,
                lastReceivedAt: now,
              },
            });

          if (country) {
            await tx
              .insert(usageCounters)
              .values({
                orgId: org.id,
                bucket,
                module: country,
                operation: evt.module,
                outcome: evt.outcome,
                metric: "geo",
                count: 1,
                lastReceivedAt: now,
              })
              .onConflictDoUpdate({
                target: [
                  usageCounters.orgId,
                  usageCounters.bucket,
                  usageCounters.module,
                  usageCounters.operation,
                  usageCounters.outcome,
                  usageCounters.metric,
                ],
                set: {
                  count: sql`${usageCounters.count} + 1`,
                  lastReceivedAt: now,
                },
              });
          }
        }

        if (evt.operation_fingerprint) {
          const insertedOp = await tx
            .insert(usageReceipts)
            .values({
              fingerprint: evt.operation_fingerprint,
              orgId: org.id,
              expiresAt,
            })
            .onConflictDoNothing()
            .returning({ fingerprint: usageReceipts.fingerprint });

          if (insertedOp.length > 0) {
            await tx
              .insert(usageCounters)
              .values({
                orgId: org.id,
                bucket,
                module: evt.module,
                operation: evt.operation,
                outcome: evt.outcome,
                metric: "operations",
                count: 1,
                lastReceivedAt: now,
              })
              .onConflictDoUpdate({
                target: [
                  usageCounters.orgId,
                  usageCounters.bucket,
                  usageCounters.module,
                  usageCounters.operation,
                  usageCounters.outcome,
                  usageCounters.metric,
                ],
                set: {
                  count: sql`${usageCounters.count} + 1`,
                  lastReceivedAt: now,
                },
              });
          }
        }
      }
    });
  } catch (error) {
    console.error("[LogIngest] counter transaction failed:", error);
    return new Response("Statistics unavailable", { status: 503 });
  }

  let failed = 0;
  let delivered = 0;
  for (let start = 0; start < dests.length; start += 6) {
    await Promise.all(
      dests.slice(start, start + 6).map(async (dest) => {
        const status = isSafeHttpsUrl(dest.endpoint)
          ? await forwardToSiem(
              dest,
              dest.format === "cef"
                ? items.map((log, i) => ({
                    ...log,
                    org_id: org.id,
                    operation: events[i]?.operation,
                    outcome: events[i]?.outcome,
                    occurred_at: events[i]?.occurred_at,
                  }))
                : items,
            )
          : "Blocked unsafe endpoint";
        if (status === "ok") delivered++;
        else failed++;
        try {
          await db
            .update(siemDestinations)
            .set({ lastStatus: status, lastSentAt: new Date() })
            .where(eq(siemDestinations.id, dest.id));
        } catch (error) {
          console.error("[LogIngest] failed to update destination status:", dest.id, error);
          failed++;
        }
      }),
    );
  }

  return Response.json(
    {
      received: items.length,
      counted,
      destinations: dests.length,
      delivered,
      failed,
    },
    { status: failed ? 502 : 200 },
  );
}
