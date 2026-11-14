type Dest = { kind: string; endpoint: string; format: string };
type Evt = any;

function toCef(e: Evt) {
  return `CEF:0|Stormshield|SEP|1.0|${e.operation}|${e.operation}|${e.outcome === "failure" ? 7 : 3}|rt=${e.occurred_at} outcome=${e.outcome} cs1=${e.org_id ?? ""}`;
}

/** Forward events to a SIEM destination over HTTPS. Returns "ok" or an error message. */
export async function forwardToSiem(dest: Dest, events: Evt[]): Promise<string> {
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
