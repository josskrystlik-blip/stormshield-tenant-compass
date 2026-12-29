import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { normalizeDomain } from "@/lib/sso-rules";
import { forwardToSiem, isSafeHttpsUrl } from "@/lib/siem.server";

const uuidSchema = z.string().uuid();
const roleSchema = z.enum(["admin", "operator", "viewer", "auditor"]);
const kindSchema = z.enum(["partner", "customer"]);
const apiModeSchema = z.enum(["mock", "live"]);
const moduleSchema = z.enum(["kas", "dke", "crypto", "kacls"]);
const configModuleSchema = z.enum(["kas", "dke", "logs", "kacls"]);

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("me") }),
  z.object({ action: z.literal("orgs.list") }),
  z.object({ action: z.literal("org.get"), orgId: uuidSchema }),
  z.object({
    action: z.literal("org.create"),
    parentId: uuidSchema,
    name: z.string().trim().min(1).max(120),
    kind: kindSchema,
    adminEmail: z.string().trim().email().max(254),
    isTest: z.boolean(),
    expiresDays: z.number().int().min(1).max(365).optional(),
    apiMode: apiModeSchema,
    monthlyQuotaOps: z.number().int().positive().max(1_000_000_000).nullable().optional(),
  }),
  z.object({
    action: z.literal("org.quota"),
    orgId: uuidSchema,
    monthlyQuotaOps: z.number().int().positive().max(1_000_000_000).nullable(),
  }),
  z.object({
    action: z.literal("org.api_mode"),
    orgId: uuidSchema,
    apiMode: apiModeSchema,
  }),
  z.object({
    action: z.literal("org.mfa"),
    orgId: uuidSchema,
    mfaRequired: z.boolean(),
  }),
  z.object({
    action: z.literal("tenant.manage"),
    orgId: uuidSchema,
    op: z.enum(["extend", "convert", "suspend"]),
  }),
  z.object({ action: z.literal("keys.list"), orgId: uuidSchema }),
  z.object({ action: z.literal("keys.sync"), orgId: uuidSchema }),
  z.object({ action: z.literal("kmaas.config_status") }),
  z.object({ action: z.literal("org.kmaas_info"), orgId: uuidSchema }),
  z.object({ action: z.literal("kmaas.health"), orgId: uuidSchema }),
  z.object({ action: z.literal("kmaas.status"), orgId: uuidSchema }),
  z.object({ action: z.literal("kmaas.certs"), orgId: uuidSchema }),
  z.object({
    action: z.literal("kmaas.dke_key"),
    orgId: uuidSchema,
    keyId: z.string().trim().min(1).max(200),
  }),
  z.object({
    action: z.literal("key.create"),
    orgId: uuidSchema,
    module: moduleSchema,
    displayName: z.string().trim().min(1).max(120),
    algorithm: z.string().trim().min(1).max(64),
  }),
  z.object({
    action: z.literal("key.update"),
    orgId: uuidSchema,
    keyId: uuidSchema,
    op: z.enum(["rotate", "enable", "disable"]),
  }),
  z.object({
    action: z.literal("key.rotation"),
    orgId: uuidSchema,
    keyId: uuidSchema,
    rotationDays: z.number().int().min(1).max(3650).nullable(),
  }),
  z.object({ action: z.literal("configs.list"), orgId: uuidSchema }),
  z.object({
    action: z.literal("config.save"),
    orgId: uuidSchema,
    module: configModuleSchema,
    config: z.record(z.string(), z.unknown()),
  }),
  z.object({ action: z.literal("ingest.get"), orgId: uuidSchema }),
  z.object({ action: z.literal("ingest.rotate"), orgId: uuidSchema }),
  z.object({
    action: z.literal("usage.list"),
    orgIds: z.array(uuidSchema).max(500),
    day: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
  }),
  z.object({
    action: z.literal("usage.geo"),
    orgIds: z.array(uuidSchema).max(500),
    days: z.number().int().min(1).max(90).optional(),
  }),
  z.object({
    action: z.literal("usage.monthly"),
    orgIds: z.array(uuidSchema).max(500),
    month: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
      .optional(),
  }),
  z.object({ action: z.literal("siem.list"), orgId: uuidSchema }),
  z.object({
    action: z.literal("siem.add"),
    orgId: uuidSchema,
    name: z.string().trim().min(1).max(120),
    kind: z.enum(["webhook", "splunk_hec", "sentinel", "syslog_http"]),
    endpoint: z.string().trim().max(500),
    format: z.enum(["json", "cef"]),
  }),
  z.object({
    action: z.literal("siem.update"),
    orgId: uuidSchema,
    id: uuidSchema,
    name: z.string().trim().min(1).max(120).optional(),
    kind: z.enum(["webhook", "splunk_hec", "sentinel", "syslog_http"]).optional(),
    endpoint: z.string().trim().max(500).optional(),
    format: z.enum(["json", "cef"]).optional(),
    enabled: z.boolean().optional(),
  }),
  z.object({ action: z.literal("siem.delete"), orgId: uuidSchema, id: uuidSchema }),
  z.object({ action: z.literal("siem.test"), orgId: uuidSchema, id: uuidSchema }),
  z.object({ action: z.literal("members.list"), orgId: uuidSchema }),
  z.object({
    action: z.literal("member.invite"),
    orgId: uuidSchema,
    email: z.string().trim().email().max(254),
    role: roleSchema,
  }),
  z.object({
    action: z.literal("member.role_update"),
    orgId: uuidSchema,
    membershipId: uuidSchema,
    role: roleSchema,
  }),
  z.object({
    action: z.literal("member.remove"),
    orgId: uuidSchema,
    membershipId: uuidSchema,
  }),
  z.object({
    action: z.literal("invitation.revoke"),
    orgId: uuidSchema,
    invitationId: uuidSchema,
  }),
  z.object({
    action: z.literal("partner.self_create"),
    name: z.string().trim().min(2).max(120),
  }),
  z.object({ action: z.literal("audit.list"), orgId: uuidSchema }),
  z.object({
    action: z.literal("audit.export_siem"),
    orgId: uuidSchema,
    sinceDays: z.number().int().min(1).max(365).nullable(),
  }),
  z.object({ action: z.literal("sso.list"), orgId: uuidSchema }),
  z.object({
    action: z.literal("sso.connection.save"),
    orgId: uuidSchema,
    provider: z.enum(["microsoft", "okta"]),
    domain: z.string().trim().min(1).max(200),
    enabled: z.boolean(),
  }),
  z.object({
    action: z.literal("sso.connection.delete"),
    orgId: uuidSchema,
    connectionId: uuidSchema,
  }),
  z.object({
    action: z.literal("sso.mapping.save"),
    orgId: uuidSchema,
    connectionId: uuidSchema,
    group: z.string().trim().min(1).max(200),
    targetOrgId: uuidSchema,
    role: roleSchema,
  }),
  z.object({
    action: z.literal("sso.mapping.delete"),
    orgId: uuidSchema,
    mappingId: uuidSchema,
  }),
  z.object({ action: z.literal("wizard.briefing") }),
  z.object({
    action: z.literal("wizard.state_update"),
    completeOnboarding: z.boolean().optional(),
    resetOnboarding: z.boolean().optional(),
    onboardingStep: z.number().int().min(0).max(2).optional(),
    snoozeAlertId: z.string().trim().min(1).max(240).optional(),
    snoozeHours: z.number().int().min(1).max(720).optional(),
    clearSnoozes: z.boolean().optional(),
    markBriefingSeen: z.boolean().optional(),
  }),
]);

export const Route = createFileRoute("/api/console/action")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { verifyConsoleRequest, unauthorizedResponse, forbiddenResponse } =
          await import("@/lib/console-auth.server");
        const user = await verifyConsoleRequest(request);
        if (!user) return unauthorizedResponse();

        let raw: unknown;
        try {
          raw = await request.json();
        } catch {
          return Response.json({ error: "Invalid JSON body" }, { status: 400 });
        }

        const parsed = bodySchema.safeParse(raw);
        if (!parsed.success) {
          return Response.json(
            { error: "Invalid input", issues: parsed.error.issues.map((i) => i.message) },
            { status: 400 },
          );
        }

        const dbApi = await import("@/db/console.server");
        const input = parsed.data;

        try {
          await dbApi.ensureBootstrappedForUser(user.uid, user.email);

          switch (input.action) {
            case "me": {
              const memberships = await dbApi.getUserMemberships(user.uid);
              return Response.json({
                user: { uid: user.uid, email: user.email, displayName: user.displayName },
                memberships,
              });
            }
            case "orgs.list": {
              const orgs = await dbApi.getVisibleOrgsForUser(user.uid);
              return Response.json({ orgs });
            }
            case "org.get": {
              if (!(await dbApi.canViewOrg(user.uid, input.orgId))) return forbiddenResponse();
              const orgs = await dbApi.getVisibleOrgsForUser(user.uid);
              const org = orgs.find((o) => o.id === input.orgId);
              if (!org) return Response.json({ error: "Not found" }, { status: 404 });
              return Response.json({ org });
            }
            case "org.create": {
              if (!(await dbApi.isOrgAdmin(user.uid, input.parentId))) return forbiddenResponse();
              const org = await dbApi.createOrgInDb(user.uid, user.email, {
                parentId: input.parentId,
                name: input.name,
                kind: input.kind,
                adminEmail: input.adminEmail,
                isTest: input.isTest,
                apiMode: input.apiMode,
                ...(input.expiresDays !== undefined ? { expiresDays: input.expiresDays } : {}),
                ...(input.monthlyQuotaOps !== undefined
                  ? { monthlyQuotaOps: input.monthlyQuotaOps }
                  : {}),
              });
              return Response.json({ org });
            }
            case "org.quota": {
              if (!(await dbApi.isOrgAdmin(user.uid, input.orgId))) return forbiddenResponse();
              const org = await dbApi.updateOrgQuotaInDb(
                user.uid,
                user.email,
                input.orgId,
                input.monthlyQuotaOps,
              );
              return Response.json({ org });
            }
            case "org.api_mode": {
              if (!(await dbApi.isOrgAdmin(user.uid, input.orgId))) return forbiddenResponse();
              const org = await dbApi.updateOrgApiModeInDb(
                user.uid,
                user.email,
                input.orgId,
                input.apiMode,
              );
              return Response.json({ org });
            }
            case "org.mfa": {
              if (!(await dbApi.isOrgAdmin(user.uid, input.orgId))) return forbiddenResponse();
              const org = await dbApi.toggleOrgMfaInDb(
                user.uid,
                user.email,
                input.orgId,
                input.mfaRequired,
              );
              return Response.json({ org });
            }
            case "tenant.manage": {
              if (!(await dbApi.isOrgAdmin(user.uid, input.orgId))) return forbiddenResponse();
              const org = await dbApi.manageTestTenantInDb(
                user.uid,
                user.email,
                input.orgId,
                input.op,
              );
              return Response.json({ org });
            }
            case "keys.list": {
              if (!(await dbApi.canViewOrg(user.uid, input.orgId))) return forbiddenResponse();
              return Response.json({ keys: await dbApi.getOrgKeysInDb(input.orgId) });
            }
            case "keys.sync": {
              if (!(await dbApi.canManageOrg(user.uid, input.orgId))) return forbiddenResponse();
              const org = await dbApi.getOrgByIdInDb(input.orgId);
              if (!org) return Response.json({ error: "Not found" }, { status: 404 });
              if (org.api_mode !== "live" || !org.sep_tenant_id) {
                const localKeys = await dbApi.getOrgKeysInDb(input.orgId);
                return Response.json({
                  mode: "mock",
                  imported: 0,
                  updated: 0,
                  total: localKeys.length,
                  keys: localKeys,
                });
              }
              const sepLive = await import("@/lib/sep-live.server");
              const modules = ["kas", "dke", "crypto", "kacls"] as const;
              const remoteKeys: {
                module: string;
                displayName: string;
                algorithm: string;
                status: string;
                versionCount: number;
              }[] = [];
              for (const mod of modules) {
                try {
                  const list = await sepLive.kmaasListKeys(org.sep_tenant_id, mod);
                  if (!Array.isArray(list)) continue;
                  for (const item of list) {
                    const name =
                      typeof item["display_name"] === "string"
                        ? item["display_name"]
                        : typeof item["id"] === "string"
                          ? item["id"]
                          : null;
                    if (!name) continue;
                    const algRaw = item["algorithm"];
                    const algorithm =
                      typeof algRaw === "string"
                        ? algRaw
                        : algRaw &&
                            typeof algRaw === "object" &&
                            "name" in algRaw &&
                            typeof (algRaw as Record<string, unknown>)["name"] === "string"
                          ? String((algRaw as Record<string, unknown>)["name"])
                          : "UNKNOWN";
                    const status = item["status"] === "disabled" ? "disabled" : "active";
                    const versions = item["versions"];
                    const versionCount =
                      typeof item["version_count"] === "number"
                        ? item["version_count"]
                        : Array.isArray(versions)
                          ? versions.length
                          : 1;
                    remoteKeys.push({
                      module: mod,
                      displayName: name,
                      algorithm,
                      status,
                      versionCount,
                    });
                  }
                } catch {
                  // Module may not be enabled for this tenant; continue syncing remaining modules.
                }
              }
              const stats = await dbApi.upsertMirroredKeysInDb(
                user.uid,
                user.email,
                input.orgId,
                remoteKeys,
              );
              const keys = await dbApi.getOrgKeysInDb(input.orgId);
              return Response.json({ mode: "live", ...stats, keys });
            }
            case "kmaas.config_status": {
              if (!(await dbApi.isPlatformAdmin(user.uid))) return forbiddenResponse();
              const sepLive = await import("@/lib/sep-live.server");
              return Response.json({
                mode: "server",
                ...sepLive.getLiveSepConfigStatus(),
              });
            }
            case "org.kmaas_info": {
              if (!(await dbApi.canViewOrg(user.uid, input.orgId))) return forbiddenResponse();
              const org = await dbApi.getOrgByIdInDb(input.orgId);
              if (!org) return Response.json({ error: "Not found" }, { status: 404 });
              const sepLive = await import("@/lib/sep-live.server");
              const status = sepLive.getLiveSepConfigStatus();
              return Response.json({
                mode: "server",
                sepTenantId: org.sep_tenant_id,
                apiMode: org.api_mode,
                apiBaseUrl: status.apiBaseUrl,
                tenantUrl: sepLive.buildKmaasTenantUrl(status.apiBaseUrl, org.sep_tenant_id),
                serverConfigured: status.configured,
              });
            }
            case "kmaas.health": {
              if (!(await dbApi.canViewOrg(user.uid, input.orgId))) return forbiddenResponse();
              const org = await dbApi.getOrgByIdInDb(input.orgId);
              if (!org) return Response.json({ error: "Not found" }, { status: 404 });
              const sepLive = await import("@/lib/sep-live.server");
              if (org.api_mode !== "live" || !sepLive.isLiveSepConfigured()) {
                return Response.json({
                  mode: "mock",
                  ok: true,
                  payload: { status: "simulated", version: "4.6.0" },
                });
              }
              const payload = await sepLive.kmaasHealth();
              return Response.json({ mode: "live", ok: true, payload });
            }
            case "kmaas.status": {
              if (!(await dbApi.canViewOrg(user.uid, input.orgId))) return forbiddenResponse();
              const org = await dbApi.getOrgByIdInDb(input.orgId);
              if (!org) return Response.json({ error: "Not found" }, { status: 404 });
              const sepLive = await import("@/lib/sep-live.server");
              if (org.api_mode !== "live" || !org.sep_tenant_id || !sepLive.isLiveSepConfigured()) {
                return Response.json({
                  mode: "mock",
                  ok: true,
                  payload: {
                    service: "kacls",
                    status: "simulated",
                    tenant_id: org.sep_tenant_id ?? org.id,
                  },
                });
              }
              const payload = await sepLive.kmaasTenantStatus(org.sep_tenant_id);
              return Response.json({ mode: "live", ok: true, payload });
            }
            case "kmaas.certs": {
              if (!(await dbApi.canViewOrg(user.uid, input.orgId))) return forbiddenResponse();
              const org = await dbApi.getOrgByIdInDb(input.orgId);
              if (!org) return Response.json({ error: "Not found" }, { status: 404 });
              const sepLive = await import("@/lib/sep-live.server");
              if (org.api_mode !== "live" || !org.sep_tenant_id || !sepLive.isLiveSepConfigured()) {
                return Response.json({
                  mode: "mock",
                  payload: {
                    note: "Simulated mode — configure SEP_API_* and switch tenant to live mode to fetch real Google Workspace CSE certificates.",
                    tenant_id: org.sep_tenant_id ?? org.id,
                    keys: [],
                  },
                });
              }
              const payload = await sepLive.kmaasCerts(org.sep_tenant_id);
              return Response.json({ mode: "live", payload });
            }
            case "kmaas.dke_key": {
              if (!(await dbApi.canViewOrg(user.uid, input.orgId))) return forbiddenResponse();
              const org = await dbApi.getOrgByIdInDb(input.orgId);
              if (!org) return Response.json({ error: "Not found" }, { status: 404 });
              const sepLive = await import("@/lib/sep-live.server");
              if (org.api_mode !== "live" || !org.sep_tenant_id || !sepLive.isLiveSepConfigured()) {
                return Response.json({
                  mode: "mock",
                  payload: {
                    note: "Simulated mode — configure SEP_API_* and switch tenant to live mode to retrieve the live Microsoft DKE public key.",
                    key_id: input.keyId,
                    tenant_id: org.sep_tenant_id ?? org.id,
                    kty: "RSA",
                    alg: "RSA-OAEP-256",
                  },
                });
              }
              const payload = await sepLive.kmaasDkeKey(org.sep_tenant_id, input.keyId);
              return Response.json({ mode: "live", payload });
            }
            case "key.create": {
              if (!(await dbApi.canManageOrg(user.uid, input.orgId))) return forbiddenResponse();
              const org = await dbApi.getOrgByIdInDb(input.orgId);
              if (org?.api_mode === "live" && org.sep_tenant_id) {
                const sepLive = await import("@/lib/sep-live.server");
                await sepLive.kmaasCreateKey(org.sep_tenant_id, input.module, {
                  display_name: input.displayName,
                  algorithm: {
                    name: input.algorithm,
                    parameters: { length: input.algorithm === "AES-GCM" ? 256 : 2048 },
                  },
                  usages: ["encrypt", "decrypt"],
                });
              }
              return Response.json({
                key: await dbApi.createKeyInDb(user.uid, user.email, input.orgId, input),
              });
            }
            case "key.update": {
              if (!(await dbApi.canManageOrg(user.uid, input.orgId))) return forbiddenResponse();
              const org = await dbApi.getOrgByIdInDb(input.orgId);
              if (org?.api_mode === "live" && org.sep_tenant_id) {
                const existingKeys = await dbApi.getOrgKeysInDb(input.orgId);
                const k = existingKeys.find((x) => x.id === input.keyId);
                if (k && ["kas", "dke", "crypto", "kacls"].includes(k.module)) {
                  const sepLive = await import("@/lib/sep-live.server");
                  const mod = k.module as "kas" | "dke" | "crypto" | "kacls";
                  if (input.op === "rotate") {
                    await sepLive.kmaasCreateKeyVersion(org.sep_tenant_id, mod, k.id);
                  } else {
                    await sepLive.kmaasUpdateKey(org.sep_tenant_id, mod, k.id, {
                      status: input.op === "enable" ? "active" : "disabled",
                    });
                  }
                }
              }
              return Response.json({
                key: await dbApi.updateKeyInDb(
                  user.uid,
                  user.email,
                  input.orgId,
                  input.keyId,
                  input.op,
                ),
              });
            }
            case "key.rotation": {
              if (!(await dbApi.canManageOrg(user.uid, input.orgId))) return forbiddenResponse();
              return Response.json({
                key: await dbApi.setKeyRotationInDb(
                  user.uid,
                  user.email,
                  input.orgId,
                  input.keyId,
                  input.rotationDays,
                ),
              });
            }
            case "configs.list": {
              if (!(await dbApi.canViewOrg(user.uid, input.orgId))) return forbiddenResponse();
              return Response.json({ configs: await dbApi.getOrgConfigsInDb(input.orgId) });
            }
            case "config.save": {
              if (!(await dbApi.canManageOrg(user.uid, input.orgId))) return forbiddenResponse();
              const org = await dbApi.getOrgByIdInDb(input.orgId);
              if (org?.api_mode === "live" && org.sep_tenant_id && input.module !== "kacls") {
                const sepLive = await import("@/lib/sep-live.server");
                await sepLive.sepFetch(
                  `/api/v1/${encodeURIComponent(org.sep_tenant_id)}/admin/${encodeURIComponent(input.module)}/conf`,
                  { method: "PATCH", body: input.config },
                );
              }
              return Response.json(
                await dbApi.saveOrgConfigInDb(
                  user.uid,
                  user.email,
                  input.orgId,
                  input.module,
                  input.config,
                ),
              );
            }
            case "ingest.get": {
              if (!(await dbApi.canManageOrg(user.uid, input.orgId))) return forbiddenResponse();
              return Response.json({ token: await dbApi.getIngestTokenInDb(input.orgId) });
            }
            case "ingest.rotate": {
              if (!(await dbApi.canManageOrg(user.uid, input.orgId))) return forbiddenResponse();
              return Response.json({
                token: await dbApi.rotateIngestTokenInDb(user.uid, user.email, input.orgId),
              });
            }
            case "usage.list": {
              const visible = new Set(
                (await dbApi.getVisibleOrgsForUser(user.uid)).map((o) => o.id),
              );
              const allowed = input.orgIds.filter((id) => visible.has(id));
              return Response.json({ usage: await dbApi.getUsageInDb(allowed, input.day) });
            }
            case "usage.geo": {
              const visible = new Set(
                (await dbApi.getVisibleOrgsForUser(user.uid)).map((o) => o.id),
              );
              const allowed = input.orgIds.filter((id) => visible.has(id));
              return Response.json({
                usage: await dbApi.getGeoUsageInDb(allowed, input.days ?? 30),
              });
            }
            case "usage.monthly": {
              const visible = new Set(
                (await dbApi.getVisibleOrgsForUser(user.uid)).map((o) => o.id),
              );
              const allowed = input.orgIds.filter((id) => visible.has(id));
              return Response.json({
                totals: await dbApi.getMonthlyOpsByOrgInDb(allowed, input.month),
              });
            }
            case "siem.list": {
              if (!(await dbApi.canViewOrg(user.uid, input.orgId))) return forbiddenResponse();
              return Response.json({ destinations: await dbApi.getOrgSiemInDb(input.orgId) });
            }
            case "siem.add": {
              if (!(await dbApi.canManageOrg(user.uid, input.orgId))) return forbiddenResponse();
              if (!isSafeHttpsUrl(input.endpoint)) {
                return Response.json(
                  { error: "Endpoint must be a public https:// URL" },
                  { status: 400 },
                );
              }
              return Response.json({
                destination: await dbApi.addSiemInDb(user.uid, user.email, input.orgId, input),
              });
            }
            case "siem.update": {
              if (!(await dbApi.canManageOrg(user.uid, input.orgId))) return forbiddenResponse();
              if (input.endpoint !== undefined && !isSafeHttpsUrl(input.endpoint)) {
                return Response.json(
                  { error: "Endpoint must be a public https:// URL" },
                  { status: 400 },
                );
              }
              return Response.json({
                destination: await dbApi.updateSiemInDb(
                  user.uid,
                  user.email,
                  input.orgId,
                  input.id,
                  {
                    ...(input.name !== undefined ? { name: input.name } : {}),
                    ...(input.kind !== undefined ? { kind: input.kind } : {}),
                    ...(input.endpoint !== undefined ? { endpoint: input.endpoint } : {}),
                    ...(input.format !== undefined ? { format: input.format } : {}),
                    ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
                  },
                ),
              });
            }
            case "siem.delete": {
              if (!(await dbApi.canManageOrg(user.uid, input.orgId))) return forbiddenResponse();
              return Response.json(
                await dbApi.deleteSiemInDb(user.uid, user.email, input.orgId, input.id),
              );
            }
            case "siem.test": {
              if (!(await dbApi.canManageOrg(user.uid, input.orgId))) return forbiddenResponse();
              const dests = await dbApi.getOrgSiemInDb(input.orgId);
              const dest = dests.find((d) => d.id === input.id);
              if (!dest) return Response.json({ error: "Not found" }, { status: 404 });
              if (!isSafeHttpsUrl(dest.endpoint)) {
                return Response.json({ status: "Blocked unsafe endpoint" });
              }
              const status = await forwardToSiem(dest, [
                {
                  event: "sep.console.test",
                  org_id: input.orgId,
                  operation: "healthcheck",
                  outcome: "success",
                  occurred_at: new Date().toISOString(),
                },
              ]);
              await dbApi.updateSiemStatusInDb(dest.id, status);
              return Response.json({ status });
            }
            case "members.list": {
              if (!(await dbApi.canViewOrg(user.uid, input.orgId))) return forbiddenResponse();
              return Response.json(await dbApi.getOrgMembersInDb(input.orgId));
            }
            case "member.invite": {
              if (!(await dbApi.isOrgAdmin(user.uid, input.orgId))) return forbiddenResponse();
              return Response.json(
                await dbApi.inviteUserInDb(
                  user.uid,
                  user.email,
                  input.orgId,
                  input.email,
                  input.role,
                ),
              );
            }
            case "member.role_update": {
              if (!(await dbApi.isOrgAdmin(user.uid, input.orgId))) return forbiddenResponse();
              return Response.json(
                await dbApi.updateMemberRoleInDb(
                  user.uid,
                  user.email,
                  input.orgId,
                  input.membershipId,
                  input.role,
                ),
              );
            }
            case "member.remove": {
              if (!(await dbApi.isOrgAdmin(user.uid, input.orgId))) return forbiddenResponse();
              return Response.json(
                await dbApi.removeMemberInDb(user.uid, user.email, input.orgId, input.membershipId),
              );
            }
            case "invitation.revoke": {
              if (!(await dbApi.isOrgAdmin(user.uid, input.orgId))) return forbiddenResponse();
              return Response.json(
                await dbApi.revokeInvitationInDb(
                  user.uid,
                  user.email,
                  input.orgId,
                  input.invitationId,
                ),
              );
            }
            case "partner.self_create": {
              const org = await dbApi.createSelfPartnerInDb(user.uid, user.email, input.name);
              return Response.json({ org });
            }
            case "audit.list": {
              if (!(await dbApi.isOrgAuditor(user.uid, input.orgId))) return forbiddenResponse();
              return Response.json({ rows: await dbApi.getOrgAuditInDb(input.orgId) });
            }
            case "audit.export_siem": {
              if (!(await dbApi.isOrgAdmin(user.uid, input.orgId))) return forbiddenResponse();
              const dests = (await dbApi.getOrgSiemInDb(input.orgId)).filter((d) => d.enabled);
              if (dests.length === 0) {
                return Response.json({ sent: 0, results: [] });
              }
              const rows = await dbApi.getAuditRowsSinceInDb(input.orgId, input.sinceDays);
              const payload = rows.map((r) => ({
                event: r.action,
                org_id: r.org_id,
                operation: r.action,
                outcome: "success",
                actor_email: r.actor_email ?? "",
                details: r.details,
                occurred_at: r.created_at,
              }));
              const results: { name: string; status: string }[] = [];
              for (let start = 0; start < dests.length; start += 6) {
                const batch = await Promise.all(
                  dests.slice(start, start + 6).map(async (dest) => {
                    const status = isSafeHttpsUrl(dest.endpoint)
                      ? await forwardToSiem(dest, payload)
                      : "Blocked unsafe endpoint";
                    await dbApi.updateSiemStatusInDb(dest.id, status);
                    return { name: dest.name, status };
                  }),
                );
                results.push(...batch);
              }
              await dbApi.writeAuditEventInDb(
                input.orgId,
                user.uid,
                user.email,
                "audit.export_siem",
                {
                  count: rows.length,
                  destinations: results.length,
                },
              );
              return Response.json({ sent: rows.length, results });
            }
            case "sso.list": {
              if (!(await dbApi.isOrgAdmin(user.uid, input.orgId))) return forbiddenResponse();
              return Response.json(await dbApi.getOrgSsoInDb(input.orgId));
            }
            case "sso.connection.save": {
              if (!(await dbApi.isOrgAdmin(user.uid, input.orgId))) return forbiddenResponse();
              const domain = normalizeDomain(input.domain);
              return Response.json({
                connection: await dbApi.saveSsoConnectionInDb(
                  user.uid,
                  user.email,
                  input.orgId,
                  input.provider,
                  domain,
                  input.enabled,
                ),
              });
            }
            case "sso.connection.delete": {
              if (!(await dbApi.isOrgAdmin(user.uid, input.orgId))) return forbiddenResponse();
              return Response.json(
                await dbApi.deleteSsoConnectionInDb(
                  user.uid,
                  user.email,
                  input.orgId,
                  input.connectionId,
                ),
              );
            }
            case "sso.mapping.save": {
              if (!(await dbApi.isOrgAdmin(user.uid, input.orgId))) return forbiddenResponse();
              if (!(await dbApi.isOrgAdmin(user.uid, input.targetOrgId))) {
                return forbiddenResponse();
              }
              return Response.json(
                await dbApi.saveSsoMappingInDb(
                  user.uid,
                  user.email,
                  input.orgId,
                  input.connectionId,
                  input.group,
                  input.targetOrgId,
                  input.role,
                ),
              );
            }
            case "sso.mapping.delete": {
              if (!(await dbApi.isOrgAdmin(user.uid, input.orgId))) return forbiddenResponse();
              return Response.json(
                await dbApi.deleteSsoMappingInDb(
                  user.uid,
                  user.email,
                  input.orgId,
                  input.mappingId,
                ),
              );
            }
            case "wizard.briefing": {
              const sepLive = await import("@/lib/sep-live.server");
              const briefing = await dbApi.getWizardBriefingInDb(
                user.uid,
                sepLive.isLiveSepConfigured(),
              );
              return Response.json({ briefing });
            }
            case "wizard.state_update": {
              const state = await dbApi.updateUserWizardStateInDb(user.uid, {
                ...(input.completeOnboarding !== undefined
                  ? { completeOnboarding: input.completeOnboarding }
                  : {}),
                ...(input.resetOnboarding !== undefined
                  ? { resetOnboarding: input.resetOnboarding }
                  : {}),
                ...(input.onboardingStep !== undefined
                  ? { onboardingStep: input.onboardingStep }
                  : {}),
                ...(input.snoozeAlertId !== undefined
                  ? { snoozeAlertId: input.snoozeAlertId }
                  : {}),
                ...(input.snoozeHours !== undefined ? { snoozeHours: input.snoozeHours } : {}),
                ...(input.clearSnoozes !== undefined ? { clearSnoozes: input.clearSnoozes } : {}),
                ...(input.markBriefingSeen !== undefined
                  ? { markBriefingSeen: input.markBriefingSeen }
                  : {}),
              });
              return Response.json({ state });
            }
          }
        } catch (error) {
          console.error("[ConsoleAPI] Action failed:", input.action, error);
          const msg = error instanceof Error ? error.message : "Request failed";
          const status =
            msg === "Domain already used" ||
            msg === "Already belongs to an organization" ||
            msg === "Cannot remove last admin"
              ? 409
              : msg === "Not found"
                ? 404
                : 500;
          return Response.json({ error: msg }, { status });
        }
      },
    },
  },
});
