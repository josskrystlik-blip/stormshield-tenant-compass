// Live client for the Stormshield SEP (cse) API. Server-only.
export async function sepFetch<T = unknown>(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const base = process.env["SEP_API_URL"];
  const name = process.env["SEP_API_KEY_NAME"];
  const value = process.env["SEP_API_KEY_VALUE"];
  if (!base || !name || !value) {
    throw new Error("Live API not configured (SEP_API_URL, SEP_API_KEY_NAME, SEP_API_KEY_VALUE).");
  }
  const res = await fetch(base.replace(/\/$/, "") + path, {
    method: init.method ?? "GET",
    headers: {
      authorization: "Basic " + btoa(`${name}:${value}`),
      "content-type": "application/json",
    },
    body: init.body ? JSON.stringify(init.body) : null,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`SEP API ${res.status}: ${text.slice(0, 300)}`);
  return (text ? JSON.parse(text) : {}) as T;
}
