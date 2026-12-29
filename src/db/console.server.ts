import { randomBytes } from "node:crypto";
import { and, desc, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import { db } from "./index.ts";
import {
  auditLog,
  invitations,
  memberships,
  moduleConfigs,
  organizations,
  sepKeys,
  siemDestinations,
  ssoConnections,
  ssoGroupMappings,
  usageCounters,
  users,
} from "./schema.ts";
import { extendedExpiry } from "../lib/tenant-lifecycle.ts";
import { monthRangeForKey } from "../lib/quota-rules.ts";
import {
  computeWizardBriefing,
  normalizeWizardState,
  type WizardBriefingResult,
} from "../lib/wizard-rules.ts";
import type {
  ApiMode,
  ConsoleAuditRow,
  ConsoleInvitation,
  ConsoleKey,
  ConsoleMembership,
  ConsoleModuleConfig,
  ConsoleOrg,
  ConsoleSiemDestination,
  ConsoleSsoConnection,
  ConsoleSsoMapping,
  OrgKind,
  OrgRole,
  UserWizardState,
} from "../lib/console-types.ts";
import type { UsageCounter } from "../lib/log-statistics.ts";

function sanitizeError(context: string, error: unknown): Error {
  console.error(`[CloudSQL] ${context}:`, error);
  return new Error("Database query failed. Please try again later.", { cause: error });
}

function mapOrg(r: typeof organizations.$inferSelect): ConsoleOrg {
  return {
    id: r.id,
    name: r.name,
    kind: r.kind as OrgKind,
    parent_id: r.parentId,
    is_demo: r.isDemo,
    is_test: r.isTest,
    expires_at: r.expiresAt ? r.expiresAt.toISOString() : null,
    status: r.status,
    sep_tenant_id: r.sepTenantId,
    api_mode: r.apiMode as ApiMode,
    mfa_required: r.mfaRequired,
    contact_email: r.contactEmail,
    monthly_quota_ops: r.monthlyQuotaOps,
    created_at: r.createdAt.toISOString(),
  };
}

function mapKey(r: typeof sepKeys.$inferSelect): ConsoleKey {
  return {
    id: r.id,
    org_id: r.orgId,
    module: r.module,
    display_name: r.displayName,
    algorithm: r.algorithm,
    status: r.status,
    version_count: r.versionCount,
    rotation_days: r.rotationDays,
    rotated_at: r.rotatedAt ? r.rotatedAt.toISOString() : null,
    created_at: r.createdAt.toISOString(),
    updated_at: r.updatedAt.toISOString(),
  };
}

function mapSiem(r: typeof siemDestinations.$inferSelect): ConsoleSiemDestination {
  return {
    id: r.id,
    org_id: r.orgId,
    name: r.name,
    kind: r.kind,
    endpoint: r.endpoint,
    format: r.format,
    enabled: r.enabled,
    last_status: r.lastStatus,
    last_sent_at: r.lastSentAt ? r.lastSentAt.toISOString() : null,
    created_at: r.createdAt.toISOString(),
  };
}

function mapAudit(r: typeof auditLog.$inferSelect): ConsoleAuditRow {
  return {
    id: r.id,
    org_id: r.orgId,
    actor_id: r.actorId,
    actor_email: r.actorEmail,
    action: r.action,
    details: r.details,
    created_at: r.createdAt.toISOString(),
  };
}

function mapUsage(r: typeof usageCounters.$inferSelect): UsageCounter {
  return {
    org_id: r.orgId,
    bucket: r.bucket.toISOString(),
    module: r.module,
    operation: r.operation,
    outcome: r.outcome,
    metric: r.metric,
    count: r.count,
    last_received_at: r.lastReceivedAt.toISOString(),
  };
}

export async function getOrCreateUser(uid: string, email: string, displayName: string | null) {
  try {
    const [row] = await db
      .insert(users)
      .values({ uid, email, displayName })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, displayName },
      })
      .returning();
    return row;
  } catch (error) {
    throw sanitizeError("getOrCreateUser", error);
  }
}

/**
 * First-run bootstrap: when the database has no platform org yet,
 * create the root platform org, grant the first signed-in user platform admin,
 * and claim any pending invitations matching their email.
 */
export async function ensureBootstrappedForUser(uid: string, email: string) {
  try {
    const existingPlatform = await db
      .select({ id: organizations.id })
      .from(organizations)
      .where(eq(organizations.kind, "platform"))
      .limit(1);

    if (existingPlatform.length === 0) {
      await db.transaction(async (tx) => {
        const check = await tx
          .select({ id: organizations.id })
          .from(organizations)
          .where(eq(organizations.kind, "platform"))
          .limit(1);
        if (check.length > 0) return;

        const [platform] = await tx
          .insert(organizations)
          .values({
            name: "Stormshield Platform",
            kind: "platform",
            contactEmail: email,
          })
          .returning();
        if (!platform) return;

        await tx
          .insert(memberships)
          .values({
            userId: uid,
            orgId: platform.id,
            role: "admin",
            email,
            source: "manual",
          })
          .onConflictDoNothing();

        const [demoPartner] = await tx
          .insert(organizations)
          .values({
            name: "Sandbox Partners",
            kind: "partner",
            parentId: platform.id,
            isDemo: true,
            contactEmail: email,
          })
          .returning();

        if (demoPartner) {
          const [demoTenant] = await tx
            .insert(organizations)
            .values({
              name: "Tenant Démo SEP",
              kind: "customer",
              parentId: demoPartner.id,
              isDemo: true,
              sepTenantId: "sep-demo-0001",
              apiMode: "mock",
              contactEmail: email,
              ingestToken: randomBytes(18).toString("hex"),
              monthlyQuotaOps: 25000,
            })
            .returning();

          if (demoTenant) {
            await tx.insert(moduleConfigs).values([
              { orgId: demoTenant.id, module: "kas", config: { enabled: true } },
              { orgId: demoTenant.id, module: "dke", config: { enabled: true } },
              {
                orgId: demoTenant.id,
                module: "logs",
                config: { enabled: true, format: "kmaas-v2" },
              },
            ]);
            await tx.insert(sepKeys).values({
              orgId: demoTenant.id,
              module: "kas",
              displayName: "kas-demo-primary",
              algorithm: "AES-256-GCM",
              status: "active",
              versionCount: 1,
              rotationDays: 90,
            });
            await tx.insert(auditLog).values({
              orgId: platform.id,
              actorId: uid,
              actorEmail: email,
              action: "platform.bootstrap",
              details: { platform: platform.name },
            });
          }
        }
      });
    }

    // Claim any pending invitations for this email
    const pending = await db
      .select()
      .from(invitations)
      .where(and(eq(invitations.email, email.toLowerCase()), isNull(invitations.acceptedAt)));

    for (const inv of pending) {
      await db
        .insert(memberships)
        .values({
          userId: uid,
          orgId: inv.orgId,
          role: inv.role,
          email: email.toLowerCase(),
          source: "manual",
        })
        .onConflictDoNothing();
      await db
        .update(invitations)
        .set({ acceptedAt: new Date() })
        .where(eq(invitations.id, inv.id));
    }
  } catch (error) {
    throw sanitizeError("ensureBootstrappedForUser", error);
  }
}

export async function getUserMemberships(
  uid: string,
): Promise<{ org_id: string; role: OrgRole }[]> {
  try {
    const rows = await db
      .select({ orgId: memberships.orgId, role: memberships.role })
      .from(memberships)
      .where(eq(memberships.userId, uid));
    return rows.map((r) => ({ org_id: r.orgId, role: r.role as OrgRole }));
  } catch (error) {
    throw sanitizeError("getUserMemberships", error);
  }
}

async function getAllOrgsRaw() {
  return db.select().from(organizations).orderBy(organizations.kind, organizations.name);
}

function ancestorChain(all: (typeof organizations.$inferSelect)[], orgId: string): string[] {
  const byId = new Map(all.map((o) => [o.id, o]));
  const chain: string[] = [];
  for (
    let id: string | null | undefined = orgId, guard = 0;
    id && guard < 20;
    id = byId.get(id)?.parentId, guard++
  ) {
    chain.push(id);
  }
  return chain;
}

function descendantIds(
  all: (typeof organizations.$inferSelect)[],
  rootIds: Set<string>,
): Set<string> {
  const visible = new Set(rootIds);
  for (let grew = true; grew;) {
    grew = false;
    for (const o of all) {
      if (o.parentId && visible.has(o.parentId) && !visible.has(o.id)) {
        visible.add(o.id);
        grew = true;
      }
    }
  }
  return visible;
}

export async function getVisibleOrgsForUser(uid: string): Promise<ConsoleOrg[]> {
  try {
    const [all, userMems] = await Promise.all([getAllOrgsRaw(), getUserMemberships(uid)]);
    const rootIds = new Set(userMems.map((m) => m.org_id));
    const visible = descendantIds(all, rootIds);
    return all.filter((o) => visible.has(o.id) || o.isDemo).map(mapOrg);
  } catch (error) {
    throw sanitizeError("getVisibleOrgsForUser", error);
  }
}

export async function getRolesForOrg(uid: string, orgId: string): Promise<OrgRole[]> {
  try {
    const [all, userMems] = await Promise.all([getAllOrgsRaw(), getUserMemberships(uid)]);
    const chain = new Set(ancestorChain(all, orgId));
    return userMems.filter((m) => chain.has(m.org_id)).map((m) => m.role);
  } catch (error) {
    throw sanitizeError("getRolesForOrg", error);
  }
}

export async function canViewOrg(uid: string, orgId: string): Promise<boolean> {
  const roles = await getRolesForOrg(uid, orgId);
  if (roles.length > 0) return true;
  try {
    const [row] = await db
      .select({ isDemo: organizations.isDemo })
      .from(organizations)
      .where(eq(organizations.id, orgId))
      .limit(1);
    return Boolean(row?.isDemo);
  } catch (error) {
    throw sanitizeError("canViewOrg", error);
  }
}

export async function canManageOrg(uid: string, orgId: string): Promise<boolean> {
  const roles = await getRolesForOrg(uid, orgId);
  return roles.includes("admin") || roles.includes("operator");
}

export async function isOrgAdmin(uid: string, orgId: string): Promise<boolean> {
  const roles = await getRolesForOrg(uid, orgId);
  return roles.includes("admin");
}

export async function isOrgAuditor(uid: string, orgId: string): Promise<boolean> {
  const roles = await getRolesForOrg(uid, orgId);
  return roles.includes("admin") || roles.includes("auditor");
}

export async function isPlatformAdmin(uid: string): Promise<boolean> {
  try {
    const [all, userMems] = await Promise.all([getAllOrgsRaw(), getUserMemberships(uid)]);
    const platformIds = new Set(all.filter((o) => o.kind === "platform").map((o) => o.id));
    return userMems.some((m) => m.role === "admin" && platformIds.has(m.org_id));
  } catch (error) {
    throw sanitizeError("isPlatformAdmin", error);
  }
}

async function writeAudit(
  orgId: string,
  actorId: string | null,
  actorEmail: string | null,
  action: string,
  details: unknown,
) {
  await db.insert(auditLog).values({ orgId, actorId, actorEmail, action, details });
}

export async function createOrgInDb(
  actorUid: string,
  actorEmail: string,
  input: {
    parentId: string;
    name: string;
    kind: Exclude<OrgKind, "platform">;
    adminEmail: string;
    isTest: boolean;
    expiresDays?: number;
    apiMode: ApiMode;
    monthlyQuotaOps?: number | null;
  },
): Promise<ConsoleOrg> {
  try {
    const [created] = await db
      .insert(organizations)
      .values({
        name: input.name.trim(),
        kind: input.kind,
        parentId: input.parentId,
        isTest: input.isTest,
        expiresAt: input.isTest
          ? new Date(Date.now() + (input.expiresDays ?? 30) * 86400000)
          : null,
        apiMode: input.apiMode,
        sepTenantId: input.kind === "customer" ? randomBytes(8).toString("hex") : null,
        contactEmail: input.adminEmail.trim().toLowerCase(),
        ingestToken: input.kind === "customer" ? randomBytes(20).toString("hex") : null,
        monthlyQuotaOps: input.kind === "customer" ? (input.monthlyQuotaOps ?? null) : null,
      })
      .returning();
    if (!created) throw new Error("Failed to create organization");

    if (input.kind === "customer") {
      await db.insert(moduleConfigs).values([
        { orgId: created.id, module: "kas", config: { enabled: true } },
        { orgId: created.id, module: "dke", config: { enabled: true } },
        { orgId: created.id, module: "logs", config: { enabled: true, format: "kmaas-v2" } },
      ]);
    }

    await db.insert(invitations).values({
      orgId: created.id,
      email: input.adminEmail.trim().toLowerCase(),
      role: "admin",
      invitedBy: actorUid,
    });

    await writeAudit(created.id, actorUid, actorEmail, "org.create", {
      name: created.name,
      kind: created.kind,
      is_test: created.isTest,
      monthly_quota_ops: created.monthlyQuotaOps,
    });
    return mapOrg(created);
  } catch (error) {
    throw sanitizeError("createOrgInDb", error);
  }
}

export async function updateOrgQuotaInDb(
  actorUid: string,
  actorEmail: string,
  orgId: string,
  monthlyQuotaOps: number | null,
): Promise<ConsoleOrg> {
  try {
    const [updated] = await db
      .update(organizations)
      .set({ monthlyQuotaOps })
      .where(eq(organizations.id, orgId))
      .returning();
    if (!updated) throw new Error("Organization not found");
    await writeAudit(orgId, actorUid, actorEmail, "org.quota_update", {
      monthly_quota_ops: monthlyQuotaOps,
    });
    return mapOrg(updated);
  } catch (error) {
    throw sanitizeError("updateOrgQuotaInDb", error);
  }
}

export async function updateOrgApiModeInDb(
  actorUid: string,
  actorEmail: string,
  orgId: string,
  apiMode: ApiMode,
): Promise<ConsoleOrg> {
  try {
    const [updated] = await db
      .update(organizations)
      .set({ apiMode })
      .where(and(eq(organizations.id, orgId), eq(organizations.kind, "customer")))
      .returning();
    if (!updated) throw new Error("Not found");
    await writeAudit(orgId, actorUid, actorEmail, "org.api_mode", { api_mode: apiMode });
    return mapOrg(updated);
  } catch (error) {
    if (error instanceof Error && error.message === "Not found") throw error;
    throw sanitizeError("updateOrgApiModeInDb", error);
  }
}

export async function toggleOrgMfaInDb(
  actorUid: string,
  actorEmail: string,
  orgId: string,
  mfaRequired: boolean,
): Promise<ConsoleOrg> {
  try {
    const [updated] = await db
      .update(organizations)
      .set({ mfaRequired })
      .where(eq(organizations.id, orgId))
      .returning();
    if (!updated) throw new Error("Organization not found");
    await writeAudit(orgId, actorUid, actorEmail, "org.mfa", { mfa_required: mfaRequired });
    return mapOrg(updated);
  } catch (error) {
    throw sanitizeError("toggleOrgMfaInDb", error);
  }
}

export async function manageTestTenantInDb(
  actorUid: string,
  actorEmail: string,
  orgId: string,
  action: "extend" | "convert" | "suspend",
): Promise<ConsoleOrg> {
  try {
    const [current] = await db
      .select()
      .from(organizations)
      .where(eq(organizations.id, orgId))
      .limit(1);
    if (!current) throw new Error("Organization not found");
    const next =
      action === "extend"
        ? {
            expiresAt: new Date(extendedExpiry(current.expiresAt?.toISOString() ?? null)),
            status: "active",
          }
        : action === "convert"
          ? { isTest: false, expiresAt: null, status: "active" }
          : { status: "suspended" };
    const [updated] = await db
      .update(organizations)
      .set(next)
      .where(eq(organizations.id, orgId))
      .returning();
    if (!updated) throw new Error("Organization not found");
    await writeAudit(orgId, actorUid, actorEmail, `tenant.${action}`, {
      expires_at: updated.expiresAt?.toISOString() ?? null,
      status: updated.status,
    });
    return mapOrg(updated);
  } catch (error) {
    throw sanitizeError("manageTestTenantInDb", error);
  }
}

export async function getOrgByIdInDb(orgId: string): Promise<ConsoleOrg | null> {
  try {
    const [row] = await db.select().from(organizations).where(eq(organizations.id, orgId)).limit(1);
    return row ? mapOrg(row) : null;
  } catch (error) {
    throw sanitizeError("getOrgByIdInDb", error);
  }
}

export async function getOrgKeysInDb(orgId: string): Promise<ConsoleKey[]> {
  try {
    const rows = await db
      .select()
      .from(sepKeys)
      .where(eq(sepKeys.orgId, orgId))
      .orderBy(sepKeys.createdAt);
    return rows.map(mapKey);
  } catch (error) {
    throw sanitizeError("getOrgKeysInDb", error);
  }
}

export async function upsertMirroredKeysInDb(
  actorUid: string,
  actorEmail: string,
  orgId: string,
  remoteKeys: {
    module: string;
    displayName: string;
    algorithm: string;
    status: string;
    versionCount: number;
  }[],
): Promise<{ imported: number; updated: number; total: number }> {
  try {
    const existing = await db.select().from(sepKeys).where(eq(sepKeys.orgId, orgId));
    const byKey = new Map(existing.map((k) => [`${k.module}:${k.displayName}`, k]));
    let imported = 0;
    let updated = 0;
    const now = new Date();

    for (const rk of remoteKeys) {
      const match = byKey.get(`${rk.module}:${rk.displayName}`);
      if (match) {
        await db
          .update(sepKeys)
          .set({
            algorithm: rk.algorithm,
            status: rk.status,
            versionCount: Math.max(match.versionCount, rk.versionCount),
            updatedAt: now,
          })
          .where(eq(sepKeys.id, match.id));
        updated++;
      } else {
        await db.insert(sepKeys).values({
          orgId,
          module: rk.module,
          displayName: rk.displayName,
          algorithm: rk.algorithm,
          status: rk.status,
          versionCount: Math.max(1, rk.versionCount),
          rotationDays: 90,
        });
        imported++;
      }
    }

    await writeAudit(orgId, actorUid, actorEmail, "keys.sync", {
      imported,
      updated,
      total: remoteKeys.length,
    });
    return { imported, updated, total: remoteKeys.length };
  } catch (error) {
    throw sanitizeError("upsertMirroredKeysInDb", error);
  }
}

export async function createKeyInDb(
  actorUid: string,
  actorEmail: string,
  orgId: string,
  input: { module: string; displayName: string; algorithm: string },
): Promise<ConsoleKey> {
  try {
    const [row] = await db
      .insert(sepKeys)
      .values({
        orgId,
        module: input.module,
        displayName: input.displayName.trim(),
        algorithm: input.algorithm.trim(),
        status: "active",
        versionCount: 1,
        rotationDays: 90,
      })
      .returning();
    if (!row) throw new Error("Failed to create key");
    await writeAudit(orgId, actorUid, actorEmail, "key.create", {
      module: input.module,
      name: input.displayName,
      algorithm: input.algorithm,
    });
    return mapKey(row);
  } catch (error) {
    throw sanitizeError("createKeyInDb", error);
  }
}

export async function updateKeyInDb(
  actorUid: string,
  actorEmail: string,
  orgId: string,
  keyId: string,
  action: "rotate" | "enable" | "disable",
): Promise<ConsoleKey> {
  try {
    const [existing] = await db
      .select()
      .from(sepKeys)
      .where(and(eq(sepKeys.id, keyId), eq(sepKeys.orgId, orgId)))
      .limit(1);
    if (!existing) throw new Error("Key not found");
    const now = new Date();
    const patch =
      action === "rotate"
        ? { versionCount: existing.versionCount + 1, rotatedAt: now, updatedAt: now }
        : { status: action === "enable" ? "active" : "disabled", updatedAt: now };
    const [updated] = await db.update(sepKeys).set(patch).where(eq(sepKeys.id, keyId)).returning();
    if (!updated) throw new Error("Key not found");
    await writeAudit(orgId, actorUid, actorEmail, `key.${action}`, { key: existing.displayName });
    return mapKey(updated);
  } catch (error) {
    throw sanitizeError("updateKeyInDb", error);
  }
}

export async function setKeyRotationInDb(
  actorUid: string,
  actorEmail: string,
  orgId: string,
  keyId: string,
  rotationDays: number | null,
): Promise<ConsoleKey> {
  try {
    const [updated] = await db
      .update(sepKeys)
      .set({ rotationDays, updatedAt: new Date() })
      .where(and(eq(sepKeys.id, keyId), eq(sepKeys.orgId, orgId)))
      .returning();
    if (!updated) throw new Error("Key not found");
    await writeAudit(orgId, actorUid, actorEmail, "key.rotation_schedule", {
      key: updated.displayName,
      rotation_days: rotationDays,
    });
    return mapKey(updated);
  } catch (error) {
    throw sanitizeError("setKeyRotationInDb", error);
  }
}

export async function getOrgConfigsInDb(orgId: string): Promise<ConsoleModuleConfig[]> {
  try {
    const rows = await db.select().from(moduleConfigs).where(eq(moduleConfigs.orgId, orgId));
    return rows.map((r) => ({
      id: r.id,
      org_id: r.orgId,
      module: r.module,
      config: r.config,
    }));
  } catch (error) {
    throw sanitizeError("getOrgConfigsInDb", error);
  }
}

export async function saveOrgConfigInDb(
  actorUid: string,
  actorEmail: string,
  orgId: string,
  module: string,
  config: Record<string, unknown>,
) {
  try {
    await db
      .insert(moduleConfigs)
      .values({ orgId, module, config, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: [moduleConfigs.orgId, moduleConfigs.module],
        set: { config, updatedAt: new Date() },
      });
    await writeAudit(orgId, actorUid, actorEmail, "config.update", { module });
    return { ok: true };
  } catch (error) {
    throw sanitizeError("saveOrgConfigInDb", error);
  }
}

export async function getIngestTokenInDb(orgId: string): Promise<string> {
  try {
    const [row] = await db
      .select({ token: organizations.ingestToken })
      .from(organizations)
      .where(eq(organizations.id, orgId))
      .limit(1);
    return row?.token ?? "";
  } catch (error) {
    throw sanitizeError("getIngestTokenInDb", error);
  }
}

export async function rotateIngestTokenInDb(
  actorUid: string,
  actorEmail: string,
  orgId: string,
): Promise<string> {
  try {
    const token = randomBytes(20).toString("hex");
    await db.update(organizations).set({ ingestToken: token }).where(eq(organizations.id, orgId));
    await writeAudit(orgId, actorUid, actorEmail, "ingest_token.rotate", {});
    return token;
  } catch (error) {
    throw sanitizeError("rotateIngestTokenInDb", error);
  }
}

export async function getUsageInDb(orgIds: string[], day?: string): Promise<UsageCounter[]> {
  if (!orgIds.length) return [];
  try {
    const endMs = day ? new Date(`${day}T00:00:00Z`).getTime() + 86400000 : Date.now();
    const startMs = day ? endMs - 86400000 : endMs - 30 * 86400000;
    const rows = await db
      .select()
      .from(usageCounters)
      .where(
        and(
          inArray(usageCounters.orgId, orgIds),
          gte(usageCounters.bucket, new Date(startMs)),
          lt(usageCounters.bucket, new Date(endMs)),
        ),
      )
      .orderBy(usageCounters.bucket);
    return rows.map(mapUsage);
  } catch (error) {
    throw sanitizeError("getUsageInDb", error);
  }
}

export async function getGeoUsageInDb(orgIds: string[], days: number): Promise<UsageCounter[]> {
  if (!orgIds.length) return [];
  try {
    const endMs = Date.now();
    const startMs = endMs - Math.max(1, Math.min(days, 90)) * 86400000;
    const rows = await db
      .select()
      .from(usageCounters)
      .where(
        and(
          inArray(usageCounters.orgId, orgIds),
          eq(usageCounters.metric, "geo"),
          gte(usageCounters.bucket, new Date(startMs)),
          lt(usageCounters.bucket, new Date(endMs)),
        ),
      )
      .orderBy(usageCounters.bucket);
    return rows.map(mapUsage);
  } catch (error) {
    throw sanitizeError("getGeoUsageInDb", error);
  }
}

export async function getMonthlyOpsByOrgInDb(
  orgIds: string[],
  month?: string,
): Promise<Record<string, number>> {
  if (!orgIds.length) return {};
  try {
    const range = monthRangeForKey(month);
    const rows = await db
      .select({
        orgId: usageCounters.orgId,
        total: sql<number>`coalesce(sum(${usageCounters.count}), 0)::int`,
      })
      .from(usageCounters)
      .where(
        and(
          inArray(usageCounters.orgId, orgIds),
          eq(usageCounters.metric, "operations"),
          gte(usageCounters.bucket, new Date(range.start)),
          lt(usageCounters.bucket, new Date(range.end)),
        ),
      )
      .groupBy(usageCounters.orgId);

    const out: Record<string, number> = {};
    for (const r of rows) out[r.orgId] = Number(r.total);
    return out;
  } catch (error) {
    throw sanitizeError("getMonthlyOpsByOrgInDb", error);
  }
}

export async function getOrgSiemInDb(orgId: string): Promise<ConsoleSiemDestination[]> {
  try {
    const rows = await db
      .select()
      .from(siemDestinations)
      .where(eq(siemDestinations.orgId, orgId))
      .orderBy(siemDestinations.createdAt);
    return rows.map(mapSiem);
  } catch (error) {
    throw sanitizeError("getOrgSiemInDb", error);
  }
}

export async function addSiemInDb(
  actorUid: string,
  actorEmail: string,
  orgId: string,
  input: { name: string; kind: string; endpoint: string; format: string },
): Promise<ConsoleSiemDestination> {
  try {
    const [row] = await db
      .insert(siemDestinations)
      .values({
        orgId,
        name: input.name.trim(),
        kind: input.kind,
        endpoint: input.endpoint.trim(),
        format: input.format,
        enabled: true,
      })
      .returning();
    if (!row) throw new Error("Failed to add SIEM destination");
    await writeAudit(orgId, actorUid, actorEmail, "siem.create", {
      name: row.name,
      kind: row.kind,
    });
    return mapSiem(row);
  } catch (error) {
    throw sanitizeError("addSiemInDb", error);
  }
}

export async function deleteSiemInDb(
  actorUid: string,
  actorEmail: string,
  orgId: string,
  id: string,
) {
  try {
    await db
      .delete(siemDestinations)
      .where(and(eq(siemDestinations.id, id), eq(siemDestinations.orgId, orgId)));
    await writeAudit(orgId, actorUid, actorEmail, "siem.delete", { id });
    return { ok: true };
  } catch (error) {
    throw sanitizeError("deleteSiemInDb", error);
  }
}

export async function updateSiemInDb(
  actorUid: string,
  actorEmail: string,
  orgId: string,
  id: string,
  patch: {
    name?: string;
    kind?: string;
    endpoint?: string;
    format?: string;
    enabled?: boolean;
  },
): Promise<ConsoleSiemDestination> {
  try {
    const set: Partial<typeof siemDestinations.$inferInsert> = {};
    if (patch.name !== undefined) set.name = patch.name.trim();
    if (patch.kind !== undefined) set.kind = patch.kind;
    if (patch.endpoint !== undefined) set.endpoint = patch.endpoint.trim();
    if (patch.format !== undefined) set.format = patch.format;
    if (patch.enabled !== undefined) set.enabled = patch.enabled;

    const [row] = await db
      .update(siemDestinations)
      .set(set)
      .where(and(eq(siemDestinations.id, id), eq(siemDestinations.orgId, orgId)))
      .returning();
    if (!row) throw new Error("Not found");
    await writeAudit(orgId, actorUid, actorEmail, "siem.update", {
      id,
      ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
      ...(patch.name !== undefined ? { name: set.name } : {}),
    });
    return mapSiem(row);
  } catch (error) {
    if (error instanceof Error && error.message === "Not found") throw error;
    throw sanitizeError("updateSiemInDb", error);
  }
}

export async function updateSiemStatusInDb(id: string, status: string) {
  try {
    await db
      .update(siemDestinations)
      .set({ lastStatus: status, lastSentAt: new Date() })
      .where(eq(siemDestinations.id, id));
  } catch (error) {
    throw sanitizeError("updateSiemStatusInDb", error);
  }
}

export async function getOrgMembersInDb(orgId: string): Promise<{
  members: ConsoleMembership[];
  invitations: ConsoleInvitation[];
}> {
  try {
    const [mRows, iRows] = await Promise.all([
      db.select().from(memberships).where(eq(memberships.orgId, orgId)),
      db
        .select()
        .from(invitations)
        .where(and(eq(invitations.orgId, orgId), isNull(invitations.acceptedAt))),
    ]);
    return {
      members: mRows.map((m) => ({
        id: m.id,
        org_id: m.orgId,
        user_id: m.userId,
        email: m.email,
        role: m.role as OrgRole,
        source: m.source,
      })),
      invitations: iRows.map((i) => ({
        id: i.id,
        org_id: i.orgId,
        email: i.email,
        role: i.role as OrgRole,
        accepted_at: i.acceptedAt ? i.acceptedAt.toISOString() : null,
        created_at: i.createdAt.toISOString(),
      })),
    };
  } catch (error) {
    throw sanitizeError("getOrgMembersInDb", error);
  }
}

export async function inviteUserInDb(
  actorUid: string,
  actorEmail: string,
  orgId: string,
  email: string,
  role: OrgRole,
) {
  try {
    const normalized = email.trim().toLowerCase();
    const [existingUser] = await db
      .select({ uid: users.uid })
      .from(users)
      .where(eq(users.email, normalized))
      .limit(1);
    if (existingUser) {
      await db
        .insert(memberships)
        .values({
          userId: existingUser.uid,
          orgId,
          role,
          email: normalized,
          source: "manual",
        })
        .onConflictDoUpdate({
          target: [memberships.userId, memberships.orgId],
          set: { role, email: normalized },
        });
      await writeAudit(orgId, actorUid, actorEmail, "user.invite", { email: normalized, role });
      return { invited: false };
    }
    await db.insert(invitations).values({
      orgId,
      email: normalized,
      role,
      invitedBy: actorUid,
    });
    await writeAudit(orgId, actorUid, actorEmail, "user.invite", { email: normalized, role });
    return { invited: true };
  } catch (error) {
    throw sanitizeError("inviteUserInDb", error);
  }
}

export async function updateMemberRoleInDb(
  actorUid: string,
  actorEmail: string,
  orgId: string,
  membershipId: string,
  role: OrgRole,
) {
  try {
    const [target] = await db
      .select()
      .from(memberships)
      .where(and(eq(memberships.id, membershipId), eq(memberships.orgId, orgId)))
      .limit(1);
    if (!target) throw new Error("Not found");
    if (target.role === "admin" && role !== "admin") {
      const admins = await db
        .select({ id: memberships.id })
        .from(memberships)
        .where(and(eq(memberships.orgId, orgId), eq(memberships.role, "admin")));
      if (admins.length <= 1) throw new Error("Cannot remove last admin");
    }
    await db.update(memberships).set({ role }).where(eq(memberships.id, membershipId));
    await writeAudit(orgId, actorUid, actorEmail, "member.role_update", {
      email: target.email ?? target.userId,
      role,
    });
    return { ok: true };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === "Not found" || error.message === "Cannot remove last admin")
    ) {
      throw error;
    }
    throw sanitizeError("updateMemberRoleInDb", error);
  }
}

export async function removeMemberInDb(
  actorUid: string,
  actorEmail: string,
  orgId: string,
  membershipId: string,
) {
  try {
    const [target] = await db
      .select()
      .from(memberships)
      .where(and(eq(memberships.id, membershipId), eq(memberships.orgId, orgId)))
      .limit(1);
    if (!target) throw new Error("Not found");
    if (target.role === "admin") {
      const admins = await db
        .select({ id: memberships.id })
        .from(memberships)
        .where(and(eq(memberships.orgId, orgId), eq(memberships.role, "admin")));
      if (admins.length <= 1) throw new Error("Cannot remove last admin");
    }
    await db.delete(memberships).where(eq(memberships.id, membershipId));
    await writeAudit(orgId, actorUid, actorEmail, "member.remove", {
      email: target.email ?? target.userId,
    });
    return { ok: true };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === "Not found" || error.message === "Cannot remove last admin")
    ) {
      throw error;
    }
    throw sanitizeError("removeMemberInDb", error);
  }
}

export async function revokeInvitationInDb(
  actorUid: string,
  actorEmail: string,
  orgId: string,
  invitationId: string,
) {
  try {
    const [deleted] = await db
      .delete(invitations)
      .where(
        and(
          eq(invitations.id, invitationId),
          eq(invitations.orgId, orgId),
          isNull(invitations.acceptedAt),
        ),
      )
      .returning();
    if (!deleted) throw new Error("Not found");
    await writeAudit(orgId, actorUid, actorEmail, "invitation.revoke", { email: deleted.email });
    return { ok: true };
  } catch (error) {
    if (error instanceof Error && error.message === "Not found") throw error;
    throw sanitizeError("revokeInvitationInDb", error);
  }
}

export async function createSelfPartnerInDb(
  uid: string,
  email: string,
  partnerName: string,
): Promise<ConsoleOrg> {
  try {
    const org = await db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: memberships.id })
        .from(memberships)
        .where(eq(memberships.userId, uid))
        .limit(1);
      if (existing.length > 0) {
        throw new Error("Already belongs to an organization");
      }
      const [created] = await tx
        .insert(organizations)
        .values({
          name: partnerName.trim(),
          kind: "partner",
          parentId: null,
          isDemo: false,
          isTest: false,
          apiMode: "mock",
          contactEmail: email.toLowerCase(),
        })
        .returning();
      if (!created) throw new Error("Failed to create partner workspace");
      await tx.insert(memberships).values({
        userId: uid,
        orgId: created.id,
        role: "admin",
        email: email.toLowerCase(),
        source: "manual",
      });
      await tx.insert(auditLog).values({
        orgId: created.id,
        actorId: uid,
        actorEmail: email.toLowerCase(),
        action: "partner.self_create",
        details: { name: created.name },
      });
      return created;
    });
    return mapOrg(org);
  } catch (error) {
    if (error instanceof Error && error.message === "Already belongs to an organization") {
      throw error;
    }
    throw sanitizeError("createSelfPartnerInDb", error);
  }
}

export async function getOrgAuditInDb(orgId: string): Promise<ConsoleAuditRow[]> {
  try {
    const rows = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.orgId, orgId))
      .orderBy(desc(auditLog.createdAt))
      .limit(200);
    return rows.map(mapAudit);
  } catch (error) {
    throw sanitizeError("getOrgAuditInDb", error);
  }
}

export async function getAuditRowsSinceInDb(
  orgId: string,
  sinceDays: number | null,
): Promise<ConsoleAuditRow[]> {
  try {
    const cutoff =
      sinceDays != null ? new Date(Date.now() - sinceDays * 24 * 60 * 60 * 1000) : null;
    const rows = await db
      .select()
      .from(auditLog)
      .where(
        cutoff
          ? and(eq(auditLog.orgId, orgId), gte(auditLog.createdAt, cutoff))
          : eq(auditLog.orgId, orgId),
      )
      .orderBy(desc(auditLog.createdAt))
      .limit(500);
    return rows.map(mapAudit);
  } catch (error) {
    throw sanitizeError("getAuditRowsSinceInDb", error);
  }
}

export async function writeAuditEventInDb(
  orgId: string,
  actorUid: string,
  actorEmail: string,
  action: string,
  details: unknown,
) {
  try {
    await writeAudit(orgId, actorUid, actorEmail, action, details);
  } catch (error) {
    throw sanitizeError("writeAuditEventInDb", error);
  }
}

export async function getOrgSsoInDb(orgId: string): Promise<{
  connections: ConsoleSsoConnection[];
  mappings: ConsoleSsoMapping[];
}> {
  try {
    const conns = await db
      .select()
      .from(ssoConnections)
      .where(eq(ssoConnections.orgId, orgId))
      .orderBy(ssoConnections.createdAt);
    if (!conns.length) return { connections: [], mappings: [] };
    const maps = await db
      .select()
      .from(ssoGroupMappings)
      .where(
        inArray(
          ssoGroupMappings.connectionId,
          conns.map((c) => c.id),
        ),
      )
      .orderBy(ssoGroupMappings.groupName);
    return {
      connections: conns.map((c) => ({
        id: c.id,
        org_id: c.orgId,
        provider: c.provider as "microsoft" | "okta",
        email_domain: c.emailDomain,
        enabled: c.enabled,
        created_at: c.createdAt.toISOString(),
      })),
      mappings: maps.map((m) => ({
        id: m.id,
        connection_id: m.connectionId,
        group_name: m.groupName,
        target_org_id: m.targetOrgId,
        role: m.role as OrgRole,
      })),
    };
  } catch (error) {
    throw sanitizeError("getOrgSsoInDb", error);
  }
}

export async function saveSsoConnectionInDb(
  actorUid: string,
  actorEmail: string,
  orgId: string,
  provider: "microsoft" | "okta",
  domain: string,
  enabled: boolean,
) {
  try {
    const [existing] = await db
      .select()
      .from(ssoConnections)
      .where(eq(ssoConnections.emailDomain, domain))
      .limit(1);
    if (existing && existing.orgId !== orgId) {
      throw new Error("Domain already used");
    }
    const [row] = await db
      .insert(ssoConnections)
      .values({ orgId, provider, emailDomain: domain, enabled })
      .onConflictDoUpdate({
        target: ssoConnections.emailDomain,
        set: { provider, enabled },
      })
      .returning();
    if (!row) throw new Error("Failed to save SSO connection");
    await writeAudit(orgId, actorUid, actorEmail, "sso.connection_save", {
      provider,
      domain,
      enabled,
    });
    return {
      id: row.id,
      org_id: row.orgId,
      provider: row.provider as "microsoft" | "okta",
      email_domain: row.emailDomain,
      enabled: row.enabled,
      created_at: row.createdAt.toISOString(),
    };
  } catch (error) {
    if (error instanceof Error && error.message === "Domain already used") throw error;
    throw sanitizeError("saveSsoConnectionInDb", error);
  }
}

export async function deleteSsoConnectionInDb(
  actorUid: string,
  actorEmail: string,
  orgId: string,
  connectionId: string,
) {
  try {
    await db
      .delete(ssoConnections)
      .where(and(eq(ssoConnections.id, connectionId), eq(ssoConnections.orgId, orgId)));
    await writeAudit(orgId, actorUid, actorEmail, "sso.connection_delete", { id: connectionId });
    return { ok: true };
  } catch (error) {
    throw sanitizeError("deleteSsoConnectionInDb", error);
  }
}

export async function saveSsoMappingInDb(
  actorUid: string,
  actorEmail: string,
  orgId: string,
  connectionId: string,
  groupName: string,
  targetOrgId: string,
  role: OrgRole,
) {
  try {
    await db
      .insert(ssoGroupMappings)
      .values({ connectionId, groupName, targetOrgId, role })
      .onConflictDoUpdate({
        target: [
          ssoGroupMappings.connectionId,
          ssoGroupMappings.groupName,
          ssoGroupMappings.targetOrgId,
        ],
        set: { role },
      });
    await writeAudit(orgId, actorUid, actorEmail, "sso.mapping_save", {
      group: groupName,
      target: targetOrgId,
      role,
    });
    return { ok: true };
  } catch (error) {
    throw sanitizeError("saveSsoMappingInDb", error);
  }
}

export async function deleteSsoMappingInDb(
  actorUid: string,
  actorEmail: string,
  orgId: string,
  mappingId: string,
) {
  try {
    await db.delete(ssoGroupMappings).where(eq(ssoGroupMappings.id, mappingId));
    await writeAudit(orgId, actorUid, actorEmail, "sso.mapping_delete", { id: mappingId });
    return { ok: true };
  } catch (error) {
    throw sanitizeError("deleteSsoMappingInDb", error);
  }
}

export interface WizardStatePatch {
  completeOnboarding?: boolean;
  resetOnboarding?: boolean;
  onboardingStep?: number;
  snoozeAlertId?: string;
  snoozeHours?: number;
  clearSnoozes?: boolean;
  markBriefingSeen?: boolean;
}

export function applyWizardStatePatch(
  current: Partial<UserWizardState> | null | undefined,
  patch: WizardStatePatch,
  now = Date.now(),
): UserWizardState {
  const next = normalizeWizardState(current);
  const dismissed = { ...next.dismissedAlerts };

  // Prune already-expired snoozes while keeping active ones
  for (const [k, until] of Object.entries(dismissed)) {
    const ts = Date.parse(until);
    if (!Number.isFinite(ts) || ts <= now) delete dismissed[k];
  }

  if (patch.clearSnoozes) {
    for (const k of Object.keys(dismissed)) delete dismissed[k];
  }
  if (patch.snoozeAlertId) {
    const hours = Math.max(1, Math.min(patch.snoozeHours ?? 24, 720));
    dismissed[patch.snoozeAlertId] = new Date(now + hours * 3600000).toISOString();
  }
  if (patch.onboardingStep !== undefined) {
    next.onboardingStep = Math.max(0, Math.min(2, Math.floor(patch.onboardingStep)));
  }
  if (patch.completeOnboarding) {
    next.onboardingCompletedAt = new Date(now).toISOString();
    next.onboardingStep = 2;
  }
  if (patch.resetOnboarding) {
    next.onboardingCompletedAt = null;
    next.onboardingStep = 0;
  }
  if (patch.markBriefingSeen) {
    next.lastBriefingSeenAt = new Date(now).toISOString();
  }

  return {
    onboardingCompletedAt: next.onboardingCompletedAt,
    onboardingStep: next.onboardingStep,
    dismissedAlerts: dismissed,
    lastBriefingSeenAt: next.lastBriefingSeenAt,
  };
}

export async function getUserWizardStateInDb(uid: string): Promise<UserWizardState> {
  try {
    const [row] = await db
      .select({ wizardState: users.wizardState })
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);
    return normalizeWizardState(row?.wizardState);
  } catch (error) {
    throw sanitizeError("getUserWizardStateInDb", error);
  }
}

export async function updateUserWizardStateInDb(
  uid: string,
  patch: WizardStatePatch,
): Promise<UserWizardState> {
  try {
    const current = await getUserWizardStateInDb(uid);
    const updated = applyWizardStatePatch(current, patch);
    await db.update(users).set({ wizardState: updated }).where(eq(users.uid, uid));
    return updated;
  } catch (error) {
    throw sanitizeError("updateUserWizardStateInDb", error);
  }
}

export async function getWizardBriefingInDb(
  uid: string,
  kmaasConfigured: boolean,
): Promise<WizardBriefingResult> {
  try {
    const [visibleOrgs, membershipsList, wizardState] = await Promise.all([
      getVisibleOrgsForUser(uid),
      getUserMemberships(uid),
      getUserWizardStateInDb(uid),
    ]);

    const customerIds = visibleOrgs
      .filter((o) => o.kind === "customer" && !o.is_demo)
      .map((o) => o.id);

    const [monthlyOpsByOrg, keyRows, siemRows, lastLogRows] =
      customerIds.length > 0
        ? await Promise.all([
            getMonthlyOpsByOrgInDb(customerIds),
            db.select().from(sepKeys).where(inArray(sepKeys.orgId, customerIds)),
            db.select().from(siemDestinations).where(inArray(siemDestinations.orgId, customerIds)),
            db
              .select({
                orgId: usageCounters.orgId,
                lastAt: sql<string | null>`max(${usageCounters.lastReceivedAt})::text`,
              })
              .from(usageCounters)
              .where(inArray(usageCounters.orgId, customerIds))
              .groupBy(usageCounters.orgId),
          ])
        : [{}, [], [], []];

    const lastLogByOrg: Record<string, string | null> = {};
    for (const r of lastLogRows) {
      if (r.lastAt) {
        const dt = new Date(r.lastAt);
        lastLogByOrg[r.orgId] = Number.isNaN(dt.getTime()) ? null : dt.toISOString();
      }
    }

    return computeWizardBriefing({
      orgs: visibleOrgs,
      memberships: membershipsList,
      monthlyOpsByOrg,
      keys: keyRows.map(mapKey),
      siem: siemRows.map(mapSiem),
      lastLogByOrg,
      kmaasConfigured,
      isDemoMode: false,
      wizardState,
    });
  } catch (error) {
    throw sanitizeError("getWizardBriefingInDb", error);
  }
}
