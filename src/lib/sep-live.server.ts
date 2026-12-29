// Live client for the Stormshield KMaaS / SEP API (OpenAPI v4.6.0). Server-only.

export type KmaasModule = "kas" | "dke" | "crypto" | "kacls";

export interface LiveSepConfigStatus {
  configured: boolean;
  apiUrlConfigured: boolean;
  apiKeyNameConfigured: boolean;
  apiKeyValueConfigured: boolean;
  apiBaseUrl: string | null;
  keyVersionNoPrefix: boolean;
  authScheme: "basic";
}

function sanitizeSepBaseUrl(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    const path = parsed.pathname.replace(/\/+$/, "");
    return `${parsed.origin}${path}`;
  } catch {
    return null;
  }
}

export function isLiveSepConfigured(): boolean {
  return Boolean(
    sanitizeSepBaseUrl(process.env["SEP_API_URL"]) &&
    process.env["SEP_API_KEY_NAME"]?.trim() &&
    process.env["SEP_API_KEY_VALUE"]?.trim(),
  );
}

export function getLiveSepConfigStatus(): LiveSepConfigStatus {
  const apiBaseUrl = sanitizeSepBaseUrl(process.env["SEP_API_URL"]);
  const apiUrlConfigured = Boolean(apiBaseUrl);
  const apiKeyNameConfigured = Boolean(process.env["SEP_API_KEY_NAME"]?.trim());
  const apiKeyValueConfigured = Boolean(process.env["SEP_API_KEY_VALUE"]?.trim());
  const keyVersionNoPrefix = ["1", "true"].includes(
    (process.env["SEP_KEY_VERSION_NO_PREFIX"] ?? "").trim().toLowerCase(),
  );
  return {
    configured: apiUrlConfigured && apiKeyNameConfigured && apiKeyValueConfigured,
    apiUrlConfigured,
    apiKeyNameConfigured,
    apiKeyValueConfigured,
    apiBaseUrl,
    keyVersionNoPrefix,
    authScheme: "basic",
  };
}

export function buildKmaasTenantUrl(
  apiBaseUrl: string | null,
  sepTenantId: string | null,
): string | null {
  const cleanBase = sanitizeSepBaseUrl(apiBaseUrl ?? undefined);
  const cleanTenant = sepTenantId?.trim();
  if (!cleanBase || !cleanTenant) return null;
  return `${cleanBase}/api/v1/${encodeURIComponent(cleanTenant)}`;
}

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

const enc = (s: string) => encodeURIComponent(s);

export function kmaasHealth(): Promise<Record<string, unknown>> {
  return sepFetch<Record<string, unknown>>("/health");
}

export function kmaasTenantStatus(tenantId: string): Promise<Record<string, unknown>> {
  return sepFetch<Record<string, unknown>>(`/api/v1/${enc(tenantId)}/status`);
}

export function kmaasCerts(tenantId: string): Promise<unknown> {
  return sepFetch<unknown>(`/api/v1/${enc(tenantId)}/certs`);
}

export function kmaasDkeKey(tenantId: string, keyId: string): Promise<Record<string, unknown>> {
  return sepFetch<Record<string, unknown>>(`/api/v1/${enc(tenantId)}/dke/${enc(keyId)}`);
}

export function kmaasListKeys(
  tenantId: string,
  moduleName: KmaasModule,
): Promise<Record<string, unknown>[]> {
  return sepFetch<Record<string, unknown>[]>(
    `/api/v1/${enc(tenantId)}/admin/${enc(moduleName)}/keys`,
  );
}

export function kmaasCreateKey(
  tenantId: string,
  moduleName: KmaasModule,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  return sepFetch<Record<string, unknown>>(
    `/api/v1/${enc(tenantId)}/admin/${enc(moduleName)}/keys`,
    { method: "POST", body },
  );
}

export function kmaasUpdateKey(
  tenantId: string,
  moduleName: KmaasModule,
  keyId: string,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  return sepFetch<Record<string, unknown>>(
    `/api/v1/${enc(tenantId)}/admin/${enc(moduleName)}/keys/${enc(keyId)}`,
    { method: "PATCH", body },
  );
}

// Note: OpenAPI v4.6.0 lists this path without the /api/v1 prefix.
// Keep /api/v1 by default; set SEP_KEY_VERSION_NO_PREFIX=true if your SEP gateway expects the unprefixed route.
export function kmaasCreateKeyVersion(
  tenantId: string,
  moduleName: KmaasModule,
  keyId: string,
): Promise<Record<string, unknown>> {
  const noPrefix = ["1", "true"].includes(
    (process.env["SEP_KEY_VERSION_NO_PREFIX"] ?? "").trim().toLowerCase(),
  );
  const path = noPrefix
    ? `/${enc(tenantId)}/admin/${enc(moduleName)}/keys/${enc(keyId)}/versions`
    : `/api/v1/${enc(tenantId)}/admin/${enc(moduleName)}/keys/${enc(keyId)}/versions`;
  return sepFetch<Record<string, unknown>>(path, { method: "POST", body: {} });
}
