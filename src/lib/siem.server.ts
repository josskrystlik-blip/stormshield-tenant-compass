type Dest = { kind: string; endpoint: string; format: string };
type Evt = any;

/** Verify that a SIEM destination URL is a public HTTPS endpoint (blocks loopback, private, link-local, metadata, and embedded credentials). */
export function isSafeHttpsUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:") return false;
    if (u.username || u.password) return false;
    const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (
      h === "localhost" ||
      h === "127.0.0.1" ||
      h === "0.0.0.0" ||
      h === "::1" ||
      h === "169.254.169.254" ||
      h.startsWith("10.") ||
      h.startsWith("127.") ||
      h.startsWith("169.254.") ||
      h.startsWith("192.168.") ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(h) ||
      /^f[cd][0-9a-f]{2}:/.test(h) ||
      /^fe[89ab][0-9a-f]:/.test(h) ||
      h.endsWith(".local") ||
      h.endsWith(".internal")
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function toCef(e: Evt) {
  return `CEF:0|Stormshield|SEP|1.0|${e.operation}|${e.operation}|${e.outcome === "failure" ? 7 : 3}|rt=${e.occurred_at} outcome=${e.outcome} cs1=${e.org_id ?? ""}`;
}

/** Forward events to a SIEM destination over HTTPS. Returns "ok" or an error message. */
export async function forwardToSiem(dest: Dest, events: Evt[]): Promise<string> {
  if (!isSafeHttpsUrl(dest.endpoint)) return "Blocked unsafe endpoint";
  try {
    let body: string;
    let contentType = "application/json";
    if (dest.kind === "splunk_hec") {
      body = events
        .map((e) => JSON.stringify({ event: e, sourcetype: "stormshield:sep" }))
        .join("\n");
    } else if (dest.format === "cef") {
      body = events.map(toCef).join("\n");
      contentType = "text/plain";
    } else {
      body = JSON.stringify(events);
    }
    const res = await fetch(dest.endpoint, {
      method: "POST",
      headers: { "content-type": contentType },
      body,
      signal: AbortSignal.timeout(8000),
    });
    return res.ok ? "ok" : `HTTP ${res.status}`;
  } catch (e) {
    return e instanceof Error ? e.message.slice(0, 120) : "error";
  }
}
