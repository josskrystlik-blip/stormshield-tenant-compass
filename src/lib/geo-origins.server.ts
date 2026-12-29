type LookupFn = (ip: string) => { country?: string } | null;

let cachedLookup: LookupFn | null | undefined;

async function getLookup(): Promise<LookupFn | null> {
  if (cachedLookup !== undefined) return cachedLookup;
  try {
    const mod = await import("geoip-country");
    const api = (mod.default ?? mod) as { lookup?: LookupFn };
    cachedLookup = typeof api.lookup === "function" ? api.lookup : null;
  } catch (error) {
    console.error("[GeoIP] offline database unavailable:", error);
    cachedLookup = null;
  }
  return cachedLookup;
}

/**
 * Resolve an IPv4/IPv6 address locally to a lowercase ISO 3166-1 alpha-2 country code.
 * No external network request is made; private/loopback/invalid addresses return null.
 */
export async function resolveCountryFromIp(ip: string): Promise<string | null> {
  const lookup = await getLookup();
  if (!lookup) return null;
  try {
    const hit = lookup(ip);
    const code = hit?.country?.trim().toLowerCase();
    return code && /^[a-z]{2}$/.test(code) ? code : null;
  } catch {
    return null;
  }
}
