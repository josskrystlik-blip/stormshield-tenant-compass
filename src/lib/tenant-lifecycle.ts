// Pure rules for test-tenant expiry and tenant health, shared by UI and tests.
export const DAY = 86400000;
export const EXPIRY_WARNING_DAYS = 7;
export const EXTEND_DAYS = 30;
export const SILENCE_HOURS = 24;

export type ExpiryPhase = "none" | "ok" | "soon" | "expired";

export function expiryState(
  org: { is_test: boolean; expires_at: string | null; status?: string },
  now = Date.now(),
) {
  if (!org.is_test || !org.expires_at)
    return { phase: "none" as ExpiryPhase, daysLeft: null as number | null };
  const ms = Date.parse(org.expires_at) - now;
  const daysLeft = Math.ceil(ms / DAY);
  const phase: ExpiryPhase =
    ms <= 0 || org.status === "suspended"
      ? "expired"
      : daysLeft <= EXPIRY_WARNING_DAYS
        ? "soon"
        : "ok";
  return { phase, daysLeft: Math.max(daysLeft, 0) };
}

/** New expiry when extending: +30 days from the later of now and the current expiry. */
export function extendedExpiry(expiresAt: string | null, now = Date.now()) {
  const base = Math.max(now, expiresAt ? Date.parse(expiresAt) : now);
  return new Date(base + EXTEND_DAYS * DAY).toISOString();
}

export type HealthLevel = "ok" | "silent" | "never" | "siem_error";

export function healthState(
  lastEventAt: string | null,
  siem: { enabled: boolean; last_status: string | null }[],
  now = Date.now(),
) {
  const siemErrors = siem.filter(
    (d) => d.enabled && d.last_status && d.last_status !== "ok",
  ).length;
  let level: HealthLevel = "ok";
  if (!lastEventAt) level = "never";
  else if (now - Date.parse(lastEventAt) > SILENCE_HOURS * 3600000) level = "silent";
  else if (siemErrors) level = "siem_error";
  return { level, siemErrors };
}
