import { z } from "zod";

export const MAX_LOG_BATCH = 5000;
export const MAX_LOG_BYTES = 5 * 1024 * 1024;
const logSchema = z.record(z.string(), z.unknown());
const business = new Set(["kas", "dke", "crypto_api", "cse"]);
const failures = new Set(["emerg", "alert", "crit", "err"]);
export type CounterEvent = {
  fingerprint: string;
  operation_fingerprint: string | null;
  occurred_at: string;
  module: string;
  operation: string;
  outcome: "success" | "failure" | "unknown";
};

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}
async function hash(value: unknown) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(stable(value)));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function label(value: unknown, max: number) {
  return typeof value === "string" && /^[a-zA-Z0-9_.:-]+$/.test(value) && value.length <= max
    ? value.toLowerCase()
    : "unknown";
}

/** JSON objects/arrays and NDJSON. Never silently truncate or discard a line. */
export function parseLogBatch(text: string): Record<string, unknown>[] {
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = text
      .trim()
      .split(/\r?\n/)
      .map((line) => JSON.parse(line));
  }
  const items = Array.isArray(payload) ? payload : [payload];
  if (!items.length || items.length > MAX_LOG_BATCH) throw new Error("Invalid batch size");
  return items.map((item) => logSchema.parse(item));
}

export async function normalizeLogBatch(
  items: Record<string, unknown>[],
  tenantId: string,
  now = new Date(),
): Promise<CounterEvent[]> {
  const events: CounterEvent[] = [];
  for (const log of items) {
    if (log["tenant_id"] !== undefined && log["tenant_id"] !== tenantId)
      throw new Error("Tenant mismatch");
    const v2 = log["log_version"] === 2;
    if (log["log_version"] !== undefined && !v2) throw new Error("Unsupported log version");
    const timestamp =
      log["timestamp"] ?? log["occurred_at"] ?? (v2 ? undefined : now.toISOString());
    if (
      typeof timestamp !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(timestamp)
    )
      throw new Error("Invalid timestamp");
    const time = new Date(timestamp);
    if (!Number.isFinite(time.getTime()) || time.getTime() > now.getTime() + 5 * 60000)
      throw new Error("Invalid timestamp");
    const operation = label(log["action"] ?? log["operation"] ?? log["event"], 64);
    const module = label(log["category"] ?? log["module"], 32);
    const error = log["error"];
    const outcome =
      failures.has(String(log["severity"])) ||
      log["outcome"] === "failure" ||
      log["status"] === "error" ||
      (error != null && typeof error === "object") ||
      (typeof log["code"] === "number" && log["code"] >= 400)
        ? "failure"
        : log["outcome"] === "success" ||
            log["severity"] === "info" ||
            log["severity"] === "warning" ||
            log["severity"] === "notice"
          ? "success"
          : "unknown";
    const fingerprint = await hash(["log", tenantId, log]);
    // Only domain business actions are operations. HTTP receive/setup/auth logs are not.
    const isOperation = v2
      ? log["kind"] === "domain" &&
        business.has(module) &&
        operation !== "setup" &&
        operation !== "unknown"
      : log["kind"] === undefined && log["operation"] !== undefined && operation !== "unknown";
    const correlation =
      typeof log["correlation_id"] === "string" && log["correlation_id"].trim()
        ? log["correlation_id"].trim()
        : fingerprint;
    events.push({
      fingerprint,
      operation_fingerprint: isOperation
        ? await hash(["operation", tenantId, module, operation, correlation])
        : null,
      occurred_at: time.toISOString(),
      module,
      operation,
      outcome,
    });
  }
  return events;
}

export type UsageCounter = {
  org_id: string;
  bucket: string;
  module: string;
  operation: string;
  outcome: string;
  metric: string;
  count: number;
  last_received_at: string;
};
export function summarizeUsage(rows: UsageCounter[]) {
  let logs = 0,
    operations = 0,
    failures = 0,
    unknown = 0,
    legacy = 0;
  const byOperation = new Map<string, number>();
  const byModule = new Map<string, number>();
  const hours = Array.from({ length: 24 }, (_, hour) => ({
    hour: `${String(hour).padStart(2, "0")}:00`,
    logs: 0,
    operations: 0,
  }));
  for (const row of rows) {
    const n = Number(row.count);
    if (!Number.isSafeInteger(n) || n < 0) throw new Error("Invalid counter");
    const h = hours[new Date(row.bucket).getUTCHours()];
    if (row.metric === "logs") {
      logs += n;
      if (h) h.logs += n;
    }
    if (row.metric === "legacy") legacy += n;
    if (row.metric !== "operations") continue;
    operations += n;
    if (row.outcome === "failure") failures += n;
    if (row.outcome === "unknown") unknown += n;
    if (h) h.operations += n;
    byOperation.set(row.operation, (byOperation.get(row.operation) ?? 0) + n);
    byModule.set(row.module, (byModule.get(row.module) ?? 0) + n);
  }
  return {
    logs,
    operations,
    failures,
    unknown,
    legacy,
    hours,
    byOperation: [...byOperation].sort((a, b) => b[1] - a[1]),
    byModule: [...byModule].sort((a, b) => b[1] - a[1]),
  };
}

export function usageToCsv(rows: UsageCounter[]) {
  const cell = (value: unknown) => {
    const text = String(value ?? "");
    const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  return [
    "org_id,bucket_utc,module,operation,outcome,metric,count",
    ...rows.map((r) =>
      [r.org_id, r.bucket, r.module, r.operation, r.outcome, r.metric, r.count].map(cell).join(","),
    ),
  ].join("\n");
}
