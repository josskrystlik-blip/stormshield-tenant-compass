// Pure security rules shared by UI, server handlers and tests.
export const DEFAULT_ROTATION_DAYS = 90;
export const ROTATION_CHOICES = [30, 90, 180, 365] as const;

type OrgLite = { id: string; parent_id: string | null; mfa_required: boolean };

/** MFA is required if any org of a membership, or any of its ancestors, requires it (inherited downward). */
export function mfaRequiredFor(memberOrgIds: string[], orgs: OrgLite[]) {
  const byId = new Map(orgs.map((o) => [o.id, o]));
  return memberOrgIds.some((start) => {
    for (
      let id: string | null | undefined = start, guard = 0;
      id && guard < 20;
      id = byId.get(id)?.parent_id, guard++
    ) {
      if (byId.get(id)?.mfa_required) return true;
    }
    return false;
  });
}

/** Rotation is due when the key's period (or the 90-day default for alerts) has elapsed since its last rotation. */
export function rotationState(
  key: {
    rotation_days: number | null;
    rotated_at: string | null;
    created_at: string;
    status: string;
  },
  now = Date.now(),
) {
  const days = key.rotation_days ?? DEFAULT_ROTATION_DAYS;
  const since = Date.parse(key.rotated_at ?? key.created_at);
  const dueAt = since + days * 86400000;
  return {
    scheduled: key.rotation_days !== null,
    due: key.status === "active" && now >= dueAt,
    dueAt: new Date(dueAt).toISOString(),
  };
}

export type AuditRow = {
  created_at: string;
  actor_email: string | null;
  action: string;
  details: unknown;
};
export type AuditFilter = { actor?: string; action?: string; sinceDays?: number | null };

export function filterAudit<T extends AuditRow>(rows: T[], f: AuditFilter, now = Date.now()): T[] {
  const actor = f.actor?.trim().toLowerCase();
  const action = f.action?.trim().toLowerCase();
  const since = f.sinceDays ? now - f.sinceDays * 86400000 : null;
  return rows.filter(
    (r) =>
      (!actor || (r.actor_email ?? "").toLowerCase().includes(actor)) &&
      (!action || r.action.toLowerCase().includes(action)) &&
      (since === null || Date.parse(r.created_at) >= since),
  );
}

const cell = (v: unknown) => {
  const s = typeof v === "string" ? v : v == null ? "" : JSON.stringify(v);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; // neutralize spreadsheet formulas
  return `"${safe.replace(/"/g, '""')}"`;
};
export function auditToCsv(rows: AuditRow[]) {
  return [
    "date,actor,action,details",
    ...rows.map((r) => [r.created_at, r.actor_email, r.action, r.details].map(cell).join(",")),
  ].join("\n");
}
