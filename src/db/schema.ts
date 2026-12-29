import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import type { UserWizardState } from "../lib/console-types.ts";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  uid: text("uid").notNull().unique(),
  email: text("email").notNull(),
  displayName: text("display_name"),
  wizardState: jsonb("wizard_state").$type<Partial<UserWizardState>>().default({}).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const organizations = pgTable("organizations", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  kind: text("kind").notNull(), // "platform" | "partner" | "customer"
  parentId: uuid("parent_id"),
  isDemo: boolean("is_demo").default(false).notNull(),
  isTest: boolean("is_test").default(false).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  status: text("status").default("active").notNull(), // "active" | "suspended"
  sepTenantId: text("sep_tenant_id"),
  apiMode: text("api_mode").default("mock").notNull(), // "mock" | "live"
  mfaRequired: boolean("mfa_required").default(false).notNull(),
  contactEmail: text("contact_email"),
  ingestToken: text("ingest_token"),
  monthlyQuotaOps: integer("monthly_quota_ops"), // nullable: soft alerts at 80% & 100%
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const memberships = pgTable(
  "memberships",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.uid, { onDelete: "cascade" }),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    role: text("role").notNull(), // "admin" | "operator" | "viewer" | "auditor"
    email: text("email"),
    source: text("source").default("manual").notNull(), // "manual" | "sso"
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("memberships_user_org_idx").on(t.userId, t.orgId)],
);

export const invitations = pgTable("invitations", {
  id: uuid("id").defaultRandom().primaryKey(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  role: text("role").notNull(),
  invitedBy: text("invited_by"),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const sepKeys = pgTable("sep_keys", {
  id: uuid("id").defaultRandom().primaryKey(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  module: text("module").notNull(), // "kas" | "dke" | "crypto"
  displayName: text("display_name").notNull(),
  algorithm: text("algorithm").notNull(),
  status: text("status").default("active").notNull(), // "active" | "disabled"
  versionCount: integer("version_count").default(1).notNull(),
  rotationDays: integer("rotation_days"),
  rotatedAt: timestamp("rotated_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const moduleConfigs = pgTable(
  "module_configs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    module: text("module").notNull(), // "kas" | "dke" | "logs"
    config: jsonb("config").$type<Record<string, unknown>>().default({}).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("module_configs_org_module_idx").on(t.orgId, t.module)],
);

export const usageCounters = pgTable(
  "usage_counters",
  {
    id: serial("id").primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    bucket: timestamp("bucket", { withTimezone: true }).notNull(),
    module: text("module").notNull(),
    operation: text("operation").notNull(),
    outcome: text("outcome").notNull(),
    metric: text("metric").notNull(), // "logs" | "operations" | "legacy"
    count: integer("count").default(0).notNull(),
    lastReceivedAt: timestamp("last_received_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("usage_counters_dim_idx").on(
      t.orgId,
      t.bucket,
      t.module,
      t.operation,
      t.outcome,
      t.metric,
    ),
  ],
);

export const usageReceipts = pgTable("usage_receipts", {
  fingerprint: text("fingerprint").primaryKey(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const siemDestinations = pgTable("siem_destinations", {
  id: uuid("id").defaultRandom().primaryKey(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  kind: text("kind").notNull(), // "webhook" | "splunk_hec" | "sentinel" | "syslog_http"
  endpoint: text("endpoint").notNull(),
  format: text("format").default("json").notNull(), // "json" | "cef"
  enabled: boolean("enabled").default(true).notNull(),
  lastStatus: text("last_status"),
  lastSentAt: timestamp("last_sent_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const auditLog = pgTable("audit_log", {
  id: uuid("id").defaultRandom().primaryKey(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  actorId: text("actor_id"),
  actorEmail: text("actor_email"),
  action: text("action").notNull(),
  details: jsonb("details").$type<unknown>().default({}).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const ssoConnections = pgTable("sso_connections", {
  id: uuid("id").defaultRandom().primaryKey(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(), // "microsoft" | "okta"
  emailDomain: text("email_domain").notNull().unique(),
  enabled: boolean("enabled").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const ssoGroupMappings = pgTable(
  "sso_group_mappings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => ssoConnections.id, { onDelete: "cascade" }),
    groupName: text("group_name").notNull(),
    targetOrgId: uuid("target_org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("sso_map_conn_group_target_idx").on(t.connectionId, t.groupName, t.targetOrgId),
  ],
);
