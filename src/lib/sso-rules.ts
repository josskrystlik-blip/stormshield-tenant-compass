export type SsoProvider = "microsoft" | "okta";
export type OrgRole = "admin" | "operator" | "viewer" | "auditor";
export type GroupMapping = { group_name: string; target_org_id: string; role: OrgRole };
export type ExistingMembership = {
  org_id: string;
  role: OrgRole;
  source: "manual" | "sso" | string;
};

/** Consumer mail domains can never be claimed by an organization. */
export const PUBLIC_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "hotmail.com",
  "hotmail.fr",
  "live.com",
  "live.fr",
  "msn.com",
  "yahoo.com",
  "yahoo.fr",
  "icloud.com",
  "me.com",
  "proton.me",
  "protonmail.com",
  "orange.fr",
  "free.fr",
  "sfr.fr",
  "laposte.net",
  "wanadoo.fr",
  "gmx.com",
  "gmx.fr",
  "aol.com",
]);

export function normalizeDomain(input: string): string {
  const d = input.trim().toLowerCase().replace(/^@/, "");
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(d) || d.length > 253)
    throw new Error("Invalid domain");
  if (PUBLIC_EMAIL_DOMAINS.has(d)) throw new Error("Public email domains cannot be used for SSO");
  return d;
}

export function emailDomain(email: string | null | undefined): string | null {
  const at = email?.lastIndexOf("@") ?? -1;
  return at > 0 ? email!.slice(at + 1).toLowerCase() : null;
}

/** Maps the auth provider recorded on the session to a console SSO provider. */
export function ssoProviderOf(authProvider: string | null | undefined): SsoProvider | null {
  if (authProvider === "azure") return "microsoft";
  if (authProvider === "custom:app-oidc") return "okta";
  return null;
}

function asGroups(v: unknown): string[] {
  if (Array.isArray(v)) return v.filter((g): g is string => typeof g === "string" && g.length > 0);
  if (typeof v === "string" && v) return [v];
  return [];
}

/** Collects group claims from user metadata and provider identities (Entra ID: object IDs or names; Okta: names). */
export function extractGroups(
  userMetadata: any,
  identities: Array<{ identity_data?: any }> = [],
): string[] {
  const sources = [userMetadata, ...identities.map((i) => i.identity_data)];
  const out = new Set<string>();
  for (const s of sources) {
    if (!s) continue;
    for (const g of [
      ...asGroups(s.groups),
      ...asGroups(s.custom_claims?.groups),
      ...asGroups(s.roles),
      ...asGroups(s.custom_claims?.roles),
    ])
      out.add(g);
  }
  return [...out];
}

const RANK: Record<OrgRole, number> = { admin: 4, operator: 3, auditor: 2, viewer: 1 };

/** Highest role per organization granted by the user's groups (group names compared case-insensitively). */
export function desiredMemberships(
  groups: string[],
  mappings: GroupMapping[],
): Map<string, OrgRole> {
  const g = new Set(groups.map((x) => x.toLowerCase()));
  const out = new Map<string, OrgRole>();
  for (const m of mappings) {
    if (!g.has(m.group_name.toLowerCase())) continue;
    const cur = out.get(m.target_org_id);
    if (!cur || RANK[m.role] > RANK[cur]) out.set(m.target_org_id, m.role);
  }
  return out;
}

/** Manual memberships are never touched; SSO memberships follow the groups exactly. */
export function planSync(existing: ExistingMembership[], desired: Map<string, OrgRole>) {
  const byOrg = new Map(existing.map((m) => [m.org_id, m]));
  const upserts: { org_id: string; role: OrgRole }[] = [];
  const removals: string[] = [];
  for (const [org_id, role] of desired) {
    const cur = byOrg.get(org_id);
    if (cur && cur.source !== "sso") continue;
    if (!cur || cur.role !== role) upserts.push({ org_id, role });
  }
  for (const m of existing)
    if (m.source === "sso" && !desired.has(m.org_id)) removals.push(m.org_id);
  return { upserts, removals };
}
