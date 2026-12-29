export type OrgKind = "platform" | "partner" | "customer";
export type OrgRole = "admin" | "operator" | "viewer" | "auditor";
export type ApiMode = "mock" | "live";

export interface ConsoleUser {
  uid: string;
  email: string;
  displayName: string | null;
}

export interface ConsoleOrg {
  id: string;
  name: string;
  kind: OrgKind;
  parent_id: string | null;
  is_demo: boolean;
  is_test: boolean;
  expires_at: string | null;
  status: string;
  sep_tenant_id: string | null;
  api_mode: ApiMode;
  mfa_required: boolean;
  contact_email: string | null;
  monthly_quota_ops: number | null;
  created_at: string;
}

export interface ConsoleMembership {
  id?: string;
  org_id: string;
  user_id?: string;
  email?: string | null;
  role: OrgRole;
  source?: string;
}

export interface ConsoleInvitation {
  id: string;
  org_id: string;
  email: string;
  role: OrgRole;
  accepted_at: string | null;
  created_at: string;
}

export interface ConsoleKey {
  id: string;
  org_id: string;
  module: string;
  display_name: string;
  algorithm: string;
  status: string;
  version_count: number;
  rotation_days: number | null;
  rotated_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ConsoleModuleConfig {
  id?: string;
  org_id: string;
  module: string;
  config: Record<string, unknown>;
}

export interface ConsoleSiemDestination {
  id: string;
  org_id: string;
  name: string;
  kind: string;
  endpoint: string;
  format: string;
  enabled: boolean;
  last_status: string | null;
  last_sent_at: string | null;
  created_at: string;
}

export interface ConsoleAuditRow {
  id: string;
  org_id: string;
  actor_id: string | null;
  actor_email: string | null;
  action: string;
  details: unknown;
  created_at: string;
}

export interface ConsoleSsoConnection {
  id: string;
  org_id: string;
  provider: "microsoft" | "okta";
  email_domain: string;
  enabled: boolean;
  created_at: string;
}

export interface ConsoleSsoMapping {
  id: string;
  connection_id: string;
  group_name: string;
  target_org_id: string;
  role: OrgRole;
}

export interface ConsoleMeResponse {
  user: ConsoleUser;
  memberships: { org_id: string; role: OrgRole }[];
}

export interface UserWizardState {
  onboardingCompletedAt: string | null;
  onboardingStep: number;
  dismissedAlerts: Record<string, string>;
  lastBriefingSeenAt: string | null;
}
