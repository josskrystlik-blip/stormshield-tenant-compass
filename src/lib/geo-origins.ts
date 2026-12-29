import type { UsageCounter } from "./log-statistics.ts";

export interface CountryMeta {
  lon: number;
  lat: number;
  fr: string;
  en: string;
}

/** Stormshield SEP primary hub location (Paris / eu-west). */
export const SEP_HUB = {
  code: "SEP",
  lon: 2.3522,
  lat: 48.8566,
  labelFr: "Stormshield SEP (eu-west)",
  labelEn: "Stormshield SEP (eu-west)",
} as const;

export const COUNTRY_META: Record<string, CountryMeta> = {
  FR: { lon: 2.21, lat: 46.23, fr: "France", en: "France" },
  DE: { lon: 10.45, lat: 51.17, fr: "Allemagne", en: "Germany" },
  GB: { lon: -2.43, lat: 54.0, fr: "Royaume-Uni", en: "United Kingdom" },
  CH: { lon: 8.23, lat: 46.82, fr: "Suisse", en: "Switzerland" },
  BE: { lon: 4.47, lat: 50.5, fr: "Belgique", en: "Belgium" },
  LU: { lon: 6.13, lat: 49.81, fr: "Luxembourg", en: "Luxembourg" },
  NL: { lon: 5.29, lat: 52.13, fr: "Pays-Bas", en: "Netherlands" },
  ES: { lon: -3.75, lat: 40.46, fr: "Espagne", en: "Spain" },
  PT: { lon: -8.22, lat: 39.4, fr: "Portugal", en: "Portugal" },
  IT: { lon: 12.57, lat: 41.87, fr: "Italie", en: "Italy" },
  AT: { lon: 14.55, lat: 47.52, fr: "Autriche", en: "Austria" },
  PL: { lon: 19.15, lat: 51.92, fr: "Pologne", en: "Poland" },
  CZ: { lon: 15.47, lat: 49.82, fr: "Tchéquie", en: "Czechia" },
  SE: { lon: 18.64, lat: 60.13, fr: "Suède", en: "Sweden" },
  NO: { lon: 8.47, lat: 60.47, fr: "Norvège", en: "Norway" },
  DK: { lon: 9.5, lat: 56.26, fr: "Danemark", en: "Denmark" },
  FI: { lon: 25.75, lat: 61.92, fr: "Finlande", en: "Finland" },
  IE: { lon: -8.24, lat: 53.41, fr: "Irlande", en: "Ireland" },
  RO: { lon: 24.97, lat: 45.94, fr: "Roumanie", en: "Romania" },
  GR: { lon: 21.82, lat: 39.07, fr: "Grèce", en: "Greece" },
  HU: { lon: 19.5, lat: 47.16, fr: "Hongrie", en: "Hungary" },
  UA: { lon: 31.17, lat: 48.38, fr: "Ukraine", en: "Ukraine" },
  TR: { lon: 35.24, lat: 38.96, fr: "Turquie", en: "Turkey" },
  RU: { lon: 60.0, lat: 58.0, fr: "Russie", en: "Russia" },
  US: { lon: -95.71, lat: 37.09, fr: "États-Unis", en: "United States" },
  CA: { lon: -106.35, lat: 56.13, fr: "Canada", en: "Canada" },
  MX: { lon: -102.55, lat: 23.63, fr: "Mexique", en: "Mexico" },
  BR: { lon: -51.93, lat: -14.24, fr: "Brésil", en: "Brazil" },
  AR: { lon: -63.62, lat: -38.42, fr: "Argentine", en: "Argentina" },
  CL: { lon: -71.54, lat: -35.68, fr: "Chili", en: "Chile" },
  CO: { lon: -74.3, lat: 4.57, fr: "Colombie", en: "Colombia" },
  MA: { lon: -7.09, lat: 31.79, fr: "Maroc", en: "Morocco" },
  DZ: { lon: 1.66, lat: 28.03, fr: "Algérie", en: "Algeria" },
  TN: { lon: 9.54, lat: 33.89, fr: "Tunisie", en: "Tunisia" },
  EG: { lon: 30.8, lat: 26.82, fr: "Égypte", en: "Egypt" },
  SN: { lon: -14.45, lat: 14.5, fr: "Sénégal", en: "Senegal" },
  CI: { lon: -5.55, lat: 7.54, fr: "Côte d’Ivoire", en: "Côte d’Ivoire" },
  NG: { lon: 8.68, lat: 9.08, fr: "Nigéria", en: "Nigeria" },
  KE: { lon: 37.91, lat: -0.02, fr: "Kenya", en: "Kenya" },
  ZA: { lon: 22.94, lat: -30.56, fr: "Afrique du Sud", en: "South Africa" },
  AE: { lon: 53.85, lat: 23.42, fr: "Émirats arabes unis", en: "United Arab Emirates" },
  SA: { lon: 45.08, lat: 23.89, fr: "Arabie saoudite", en: "Saudi Arabia" },
  IL: { lon: 34.85, lat: 31.05, fr: "Israël", en: "Israel" },
  IN: { lon: 78.96, lat: 20.59, fr: "Inde", en: "India" },
  CN: { lon: 104.2, lat: 35.86, fr: "Chine", en: "China" },
  HK: { lon: 114.17, lat: 22.32, fr: "Hong Kong", en: "Hong Kong" },
  TW: { lon: 120.96, lat: 23.7, fr: "Taïwan", en: "Taiwan" },
  JP: { lon: 138.25, lat: 36.2, fr: "Japon", en: "Japan" },
  KR: { lon: 127.77, lat: 35.91, fr: "Corée du Sud", en: "South Korea" },
  SG: { lon: 103.82, lat: 1.35, fr: "Singapour", en: "Singapore" },
  TH: { lon: 100.99, lat: 15.87, fr: "Thaïlande", en: "Thailand" },
  VN: { lon: 108.28, lat: 14.06, fr: "Viêt Nam", en: "Vietnam" },
  ID: { lon: 113.92, lat: -0.79, fr: "Indonésie", en: "Indonesia" },
  MY: { lon: 101.98, lat: 4.21, fr: "Malaisie", en: "Malaysia" },
  PH: { lon: 121.77, lat: 12.88, fr: "Philippines", en: "Philippines" },
  AU: { lon: 133.78, lat: -25.27, fr: "Australie", en: "Australia" },
  NZ: { lon: 174.89, lat: -40.9, fr: "Nouvelle-Zélande", en: "New Zealand" },
  BG: { lon: 25.49, lat: 42.73, fr: "Bulgarie", en: "Bulgaria" },
  SK: { lon: 19.7, lat: 48.67, fr: "Slovaquie", en: "Slovakia" },
  HR: { lon: 15.2, lat: 45.1, fr: "Croatie", en: "Croatia" },
  SI: { lon: 14.99, lat: 46.15, fr: "Slovénie", en: "Slovenia" },
  EE: { lon: 25.01, lat: 58.6, fr: "Estonie", en: "Estonia" },
  LV: { lon: 24.6, lat: 56.88, fr: "Lettonie", en: "Latvia" },
  LT: { lon: 23.88, lat: 55.17, fr: "Lituanie", en: "Lithuania" },
  IS: { lon: -19.02, lat: 64.96, fr: "Islande", en: "Iceland" },
};

export interface GeoFlow {
  country: string;
  success: number;
  failure: number;
  unknown: number;
  total: number;
  failureRate: number;
  lastSeenAt: string | null;
}

export function getCountryLabel(code: string, lang: "fr" | "en"): string {
  const upper = code.toUpperCase();
  const meta = COUNTRY_META[upper];
  if (meta) return lang === "fr" ? meta.fr : meta.en;
  return upper;
}

export function getCountryFlag(code: string): string {
  const upper = code.toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper)) return "🌐";
  return String.fromCodePoint(
    0x1f1e6 + upper.charCodeAt(0) - 65,
    0x1f1e6 + upper.charCodeAt(1) - 65,
  );
}

/** Aggregate hourly `metric === "geo"` usage counters by ISO country code. */
export function summarizeGeoCounters(rows: UsageCounter[]): GeoFlow[] {
  const byCountry = new Map<
    string,
    { success: number; failure: number; unknown: number; lastSeenAt: string | null }
  >();
  for (const row of rows) {
    if (row.metric !== "geo") continue;
    const country = row.module.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(country)) continue;
    const count = Number(row.count);
    if (!Number.isSafeInteger(count) || count <= 0) continue;

    let entry = byCountry.get(country);
    if (!entry) {
      entry = { success: 0, failure: 0, unknown: 0, lastSeenAt: null };
      byCountry.set(country, entry);
    }
    if (row.outcome === "failure") entry.failure += count;
    else if (row.outcome === "success") entry.success += count;
    else entry.unknown += count;

    if (
      row.last_received_at &&
      (!entry.lastSeenAt || Date.parse(row.last_received_at) > Date.parse(entry.lastSeenAt))
    ) {
      entry.lastSeenAt = row.last_received_at;
    }
  }

  return [...byCountry.entries()]
    .map(([country, v]) => {
      const total = v.success + v.failure + v.unknown;
      return {
        country,
        success: v.success,
        failure: v.failure,
        unknown: v.unknown,
        total,
        failureRate: total > 0 ? v.failure / total : 0,
        lastSeenAt: v.lastSeenAt,
      };
    })
    .sort((a, b) => b.total - a.total);
}

function getNested(obj: Record<string, unknown>, path: string[]): unknown {
  let cur: unknown = obj;
  for (const key of path) {
    if (!cur || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[key];
  }
  return cur;
}

function cleanIpCandidate(raw: string): string | null {
  const first = raw.split(",")[0]?.trim() ?? "";
  if (!first) return null;
  // Bracketed IPv6 with optional port: [2001:db8::1]:443
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(first);
  const stripped = bracketed
    ? (bracketed[1] ?? "")
    : /^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(first)
      ? first.slice(0, first.lastIndexOf(":"))
      : first;
  if (!stripped || stripped.length > 64) return null;
  // Accept simple IPv4 or IPv6 syntax
  if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(stripped) && !stripped.includes(":")) return null;
  return stripped;
}

const IP_PATHS: string[][] = [
  ["client_ip"],
  ["src_ip"],
  ["source_ip"],
  ["remote_addr"],
  ["remote_ip"],
  ["ip"],
  ["http", "client_ip"],
  ["http", "remote_addr"],
  ["source", "ip"],
  ["client", "ip"],
  ["network", "client", "ip"],
  ["request", "ip"],
];

/**
 * Extract a client IP candidate strictly in memory from a KMaaS v2 / SEP log entry.
 * Callers must resolve it locally to a country code and discard the IP immediately.
 */
export function extractClientIpFromLog(log: Record<string, unknown>): string | null {
  for (const path of IP_PATHS) {
    const val = getNested(log, path);
    if (typeof val === "string") {
      const cleaned = cleanIpCandidate(val);
      if (cleaned) return cleaned;
    }
  }
  return null;
}

export function flowSeverity(failureRate: number): "ok" | "warning" | "high" {
  if (failureRate >= 0.15) return "high";
  if (failureRate >= 0.05) return "warning";
  return "ok";
}
