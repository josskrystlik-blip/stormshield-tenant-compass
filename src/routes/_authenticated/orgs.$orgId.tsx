import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import {
  consoleAuditQuery,
  consoleConfigsQuery,
  consoleIngestTokenQuery,
  consoleKeysQuery,
  consoleMeQuery,
  consoleMembersQuery,
  consoleMonthlyOpsQuery,
  consoleMutations,
  consoleOrgKmaasInfoQuery,
  consoleOrgQuery,
  consoleOrgsQuery,
  consoleSiemQuery,
  consoleUsageQuery,
} from "@/lib/console-api";
import type { ApiMode, ConsoleOrg, ConsoleSiemDestination, OrgRole } from "@/lib/console-types";
import { useT } from "@/lib/i18n";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { OrgBadge } from "@/components/OrgBadge";
import { QuotaBadge, QuotaBar } from "@/components/QuotaBadge";
import { GeoFlowMap } from "@/components/GeoFlowMap";
import { UsagePanel } from "@/components/UsagePanel";
import { CreateOrgDialog } from "@/components/CreateOrgDialog";
import { SsoPanel } from "@/components/SsoPanel";
import { toast } from "sonner";
import {
  Copy,
  KeyRound,
  Lock,
  Pencil,
  RefreshCw,
  RotateCw,
  Send,
  Trash2,
  UserMinus,
} from "lucide-react";
import { expiryState, healthState } from "@/lib/tenant-lifecycle";
import { quotaState } from "@/lib/quota-rules";
import { auditToCsv, filterAudit, ROTATION_CHOICES, rotationState } from "@/lib/security-rules";

export const Route = createFileRoute("/_authenticated/orgs/$orgId")({
  head: () => ({
    meta: [
      { title: "Organisation — SEP Console" },
      {
        name: "description",
        content: "Détail d'une organisation : clés, configuration, consommation, SIEM.",
      },
      { property: "og:title", content: "Organisation — SEP Console" },
      { property: "og:description", content: "Détail d'organisation SEP." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: OrgPage,
});

const err = (e: unknown) => toast.error(e instanceof Error ? e.message : String(e));

function useRights(orgId: string) {
  const { data: me } = useQuery(consoleMeQuery);
  const { data: orgs = [] } = useQuery(consoleOrgsQuery);
  const byId = new Map(orgs.map((o) => [o.id, o]));
  const chain: string[] = [];
  for (let id: string | null | undefined = orgId; id; id = byId.get(id)?.parent_id) chain.push(id);
  const roles = me?.memberships.filter((m) => chain.includes(m.org_id)).map((m) => m.role) ?? [];
  return {
    admin: roles.includes("admin"),
    manage: roles.includes("admin") || roles.includes("operator"),
    auditor: roles.includes("admin") || roles.includes("auditor"),
  };
}

function OrgPage() {
  const { orgId } = Route.useParams();
  const { t } = useT();
  const { data: org } = useQuery(consoleOrgQuery(orgId));
  const { data: orgs = [] } = useQuery(consoleOrgsQuery);
  const rights = useRights(orgId);
  const isCustomer = org?.kind === "customer";
  const scopeIds = useMemo(
    () => (org ? (isCustomer ? [org.id] : descendants(orgs, org.id)) : []),
    [org, orgs, isCustomer],
  );
  const { data: monthlyOps = {} } = useQuery({
    ...consoleMonthlyOpsQuery(scopeIds),
    enabled: scopeIds.length > 0,
  });

  if (!org) return null;
  const children = orgs.filter((o) => o.parent_id === org.id);
  const selfUsed = monthlyOps[org.id] ?? 0;
  const selfQuota = quotaState(selfUsed, org.monthly_quota_ops);

  return (
    <div className="space-y-6">
      <div className="grid min-w-0 gap-4 sm:flex sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:flex sm:flex-wrap">
            <h1 className="min-w-0 break-words text-2xl font-semibold">{org.name}</h1>
            <span className="shrink-0">
              <OrgBadge org={org} />
            </span>
            {isCustomer && org.monthly_quota_ops != null && (
              <QuotaBadge level={selfQuota.level} percent={selfQuota.percent} />
            )}
          </div>
          <p className="mt-1 break-all font-mono text-xs text-muted-foreground">
            {org.sep_tenant_id ? `${t("sepTenant")}: ${org.sep_tenant_id}` : org.id}
            {org.expires_at &&
              ` · ${t("expires")} ${new Date(org.expires_at).toLocaleDateString()}`}
          </p>
        </div>
        {!isCustomer && rights.admin && (
          <CreateOrgDialog parents={[{ id: org.id, name: org.name, kind: org.kind }]} />
        )}
      </div>

      {isCustomer && (
        <div className="rounded-lg border bg-card p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              {t("monthlyQuotaOps")}
            </span>
            <span className="text-xs text-muted-foreground">{t("quotaSoftNote")}</span>
          </div>
          <QuotaBar used={selfUsed} limit={org.monthly_quota_ops} />
        </div>
      )}

      <ExpiryBanner org={org} canAct={rights.admin} />
      {org.is_demo && !rights.manage && (
        <div className="rounded border border-accent bg-accent/10 px-4 py-2 text-sm">
          {t("demoReadOnly")}
        </div>
      )}

      <Tabs defaultValue={isCustomer ? "keys" : "children"}>
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:flex sm:w-fit sm:flex-wrap [&>button]:min-h-11 [&>button]:whitespace-normal">
          {!isCustomer && <TabsTrigger value="children">{t("children")}</TabsTrigger>}
          {isCustomer && <TabsTrigger value="keys">{t("keys")}</TabsTrigger>}
          {isCustomer && <TabsTrigger value="config">{t("config")}</TabsTrigger>}
          {isCustomer && <TabsTrigger value="health">{t("health")}</TabsTrigger>}
          <TabsTrigger value="origins">{t("geoMapTab")}</TabsTrigger>
          <TabsTrigger value="usage">{t("usage")}</TabsTrigger>
          {isCustomer && <TabsTrigger value="siem">{t("siem")}</TabsTrigger>}
          <TabsTrigger value="users">{t("users")}</TabsTrigger>
          {rights.auditor && <TabsTrigger value="audit">{t("audit")}</TabsTrigger>}
          {rights.admin && <TabsTrigger value="security">{t("security")}</TabsTrigger>}
          {rights.admin && !isCustomer && <TabsTrigger value="sso">{t("sso")}</TabsTrigger>}
        </TabsList>
        {!isCustomer && (
          <TabsContent value="children">
            <Children list={children} allOrgs={orgs} monthlyOps={monthlyOps} />
          </TabsContent>
        )}
        {isCustomer && (
          <TabsContent value="keys">
            <Keys orgId={orgId} canManage={rights.manage} />
          </TabsContent>
        )}
        {isCustomer && (
          <TabsContent value="config">
            <Config orgId={orgId} canManage={rights.manage} />
          </TabsContent>
        )}
        {isCustomer && (
          <TabsContent value="health">
            <Health orgId={orgId} />
          </TabsContent>
        )}
        <TabsContent value="origins">
          <GeoFlowMap
            orgIds={scopeIds}
            scopeLabel={org.name}
            customers={
              isCustomer
                ? []
                : orgs
                    .filter((o) => scopeIds.includes(o.id))
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .map((o) => ({ id: o.id, name: o.name }))
            }
          />
        </TabsContent>
        <TabsContent value="usage">
          <UsagePanel orgIds={scopeIds} />
        </TabsContent>
        {isCustomer && (
          <TabsContent value="siem">
            <Siem orgId={orgId} canManage={rights.manage} />
          </TabsContent>
        )}
        <TabsContent value="users">
          <Users orgId={orgId} isAdmin={rights.admin} />
        </TabsContent>
        {rights.auditor && (
          <TabsContent value="audit">
            <Audit orgId={orgId} isAdmin={rights.admin} />
          </TabsContent>
        )}
        {rights.admin && (
          <TabsContent value="security">
            <OrgSecurity org={org} allOrgs={orgs} monthlyOps={monthlyOps} />
          </TabsContent>
        )}
        {rights.admin && !isCustomer && (
          <TabsContent value="sso">
            <SsoPanel orgId={orgId} />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

function ExpiryBanner({
  org,
  canAct,
}: {
  org: { id: string; is_test: boolean; expires_at: string | null; status: string };
  canAct: boolean;
}) {
  const { t } = useT();
  const qc = useQueryClient();
  const { phase, daysLeft } = expiryState(org);
  if (phase !== "soon" && phase !== "expired") return null;
  async function act(action: "extend" | "convert") {
    try {
      await consoleMutations.manageTestTenant(org.id, action);
      toast.success(t(action === "extend" ? "extended" : "converted"));
      qc.invalidateQueries({ queryKey: ["console", "org", org.id] });
      qc.invalidateQueries({ queryKey: ["console", "orgs"] });
    } catch (x) {
      err(x);
    }
  }
  return (
    <div
      className={`grid gap-3 rounded border px-4 py-2 text-sm sm:flex sm:items-center sm:justify-between ${phase === "expired" ? "border-destructive bg-destructive/10" : "border-accent bg-accent/10"}`}
    >
      <span>
        {phase === "expired"
          ? t("expiredTenant")
          : t("expiresSoon").replace("{n}", String(daysLeft))}
      </span>
      {canAct && (
        <div className="grid gap-2 sm:flex">
          <Button size="sm" variant="outline" onClick={() => act("extend")}>
            {t("extend30")}
          </Button>
          <Button size="sm" onClick={() => act("convert")}>
            {t("convertProd")}
          </Button>
        </div>
      )}
    </div>
  );
}

function Health({ orgId }: { orgId: string }) {
  const { t } = useT();
  const { data: siem = [] } = useQuery(consoleSiemQuery(orgId));
  const { data: usage = [] } = useQuery(consoleUsageQuery([orgId]));
  const [healthResult, setHealthResult] = useState<{
    mode: "mock" | "live";
    payload: Record<string, unknown>;
  } | null>(null);
  const [statusResult, setStatusResult] = useState<{
    mode: "mock" | "live";
    payload: Record<string, unknown>;
  } | null>(null);
  const [certsDialog, setCertsDialog] = useState<{
    mode: "mock" | "live";
    payload: unknown;
  } | null>(null);
  const [checking, setChecking] = useState<string | null>(null);

  const last = useMemo(() => {
    let latest: string | null = null;
    for (const row of usage) {
      if (!row.last_received_at) continue;
      if (!latest || Date.parse(row.last_received_at) > Date.parse(latest)) {
        latest = row.last_received_at;
      }
    }
    return latest;
  }, [usage]);
  const { level } = healthState(last, siem);
  const msg = {
    ok: "healthOk",
    silent: "healthSilent",
    never: "healthNever",
    siem_error: "healthSiem",
  }[level] as "healthOk";
  const fmt = (d: string | null | undefined) => (d ? new Date(d).toLocaleString() : t("never"));

  async function runCheck(kind: "health" | "status" | "certs") {
    setChecking(kind);
    try {
      if (kind === "health") {
        const res = await consoleMutations.kmaasHealth(orgId);
        setHealthResult({ mode: res.mode, payload: res.payload });
      } else if (kind === "status") {
        const res = await consoleMutations.kmaasStatus(orgId);
        setStatusResult({ mode: res.mode, payload: res.payload });
      } else {
        const res = await consoleMutations.kmaasCerts(orgId);
        setCertsDialog({ mode: res.mode, payload: res.payload });
      }
    } catch (x) {
      err(x);
    } finally {
      setChecking(null);
    }
  }

  return (
    <div className="space-y-4">
      <div
        className={`rounded border px-4 py-3 text-sm ${level === "ok" ? "border-primary bg-primary/10" : "border-destructive bg-destructive/10"}`}
      >
        {t(msg)}
      </div>
      <div className="rounded-lg border bg-card">
        <Table>
          <TableBody>
            <TableRow>
              <TableCell className="font-medium">{t("lastLog")}</TableCell>
              <TableCell>{fmt(last)}</TableCell>
            </TableRow>
            {siem.map((d) => (
              <TableRow key={d.id}>
                <TableCell className="font-medium">
                  {t("lastSiem")} — {d.name}
                </TableCell>
                <TableCell>
                  {fmt(d.last_sent_at)}{" "}
                  {d.last_status && (
                    <Badge variant={d.last_status === "ok" ? "default" : "destructive"}>
                      {d.last_status}
                    </Badge>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="space-y-3 rounded-lg border bg-card p-4">
        <h3 className="text-sm font-semibold">{t("kmaasSectionTitle")}</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-2 rounded border p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium">{t("kmaasHealth")}</span>
              {healthResult && (
                <Badge variant={healthResult.mode === "live" ? "default" : "secondary"}>
                  {healthResult.mode === "live" ? t("kmaasLive") : t("kmaasSimulated")}
                </Badge>
              )}
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={checking === "health"}
              onClick={() => runCheck("health")}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checking === "health" ? "animate-spin" : ""}`} />
              {t("kmaasCheck")}
            </Button>
            {healthResult && (
              <pre className="max-h-28 overflow-auto rounded bg-muted p-2 font-mono text-[11px]">
                {JSON.stringify(healthResult.payload, null, 2)}
              </pre>
            )}
          </div>

          <div className="space-y-2 rounded border p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium">{t("kmaasStatus")}</span>
              {statusResult && (
                <Badge variant={statusResult.mode === "live" ? "default" : "secondary"}>
                  {statusResult.mode === "live" ? t("kmaasLive") : t("kmaasSimulated")}
                </Badge>
              )}
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={checking === "status"}
              onClick={() => runCheck("status")}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checking === "status" ? "animate-spin" : ""}`} />
              {t("kmaasCheck")}
            </Button>
            {statusResult && (
              <pre className="max-h-28 overflow-auto rounded bg-muted p-2 font-mono text-[11px]">
                {JSON.stringify(statusResult.payload, null, 2)}
              </pre>
            )}
          </div>

          <div className="space-y-2 rounded border p-3">
            <div className="text-xs font-medium">{t("kmaasCerts")}</div>
            <Button
              size="sm"
              variant="outline"
              disabled={checking === "certs"}
              onClick={() => runCheck("certs")}
            >
              <KeyRound className="h-3.5 w-3.5" />
              {t("kmaasCheck")}
            </Button>
          </div>
        </div>
      </div>

      <Dialog open={certsDialog != null} onOpenChange={(open) => !open && setCertsDialog(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {t("kaclsCertsTitle")}
              {certsDialog && (
                <Badge variant={certsDialog.mode === "live" ? "default" : "secondary"}>
                  {certsDialog.mode === "live" ? t("kmaasLive") : t("kmaasSimulated")}
                </Badge>
              )}
            </DialogTitle>
          </DialogHeader>
          <pre className="max-h-96 overflow-auto rounded border bg-muted p-3 font-mono text-xs">
            {JSON.stringify(certsDialog?.payload ?? {}, null, 2)}
          </pre>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                navigator.clipboard.writeText(JSON.stringify(certsDialog?.payload ?? {}, null, 2));
                toast.success("OK");
              }}
            >
              <Copy className="h-4 w-4" />
              {t("copyJson")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function descendants(orgs: { id: string; parent_id: string | null; kind: string }[], root: string) {
  const out: string[] = [];
  const stack = [root];
  while (stack.length) {
    const id = stack.pop()!;
    for (const o of orgs)
      if (o.parent_id === id) {
        stack.push(o.id);
        if (o.kind === "customer") out.push(o.id);
      }
  }
  return out;
}

function Children({
  list,
  allOrgs,
  monthlyOps,
}: {
  list: ConsoleOrg[];
  allOrgs: ConsoleOrg[];
  monthlyOps: Record<string, number>;
}) {
  const { t } = useT();
  if (!list.length) return <p className="py-6 text-sm text-muted-foreground">{t("noData")}</p>;
  return (
    <div className="rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("name")}</TableHead>
            <TableHead>{t("type")}</TableHead>
            <TableHead className="min-w-44">{t("monthlyQuotaOps")}</TableHead>
            <TableHead>{t("status")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.map((o) => {
            const ids = o.kind === "customer" ? [o.id] : descendants(allOrgs, o.id);
            const used = ids.reduce((acc, id) => acc + (monthlyOps[id] ?? 0), 0);
            const limit =
              o.kind === "customer"
                ? o.monthly_quota_ops
                : (() => {
                    const kids = allOrgs.filter((x) => ids.includes(x.id));
                    const quotas = kids
                      .map((x) => x.monthly_quota_ops)
                      .filter((q): q is number => q != null && q > 0);
                    return quotas.length > 0 ? quotas.reduce((a, b) => a + b, 0) : null;
                  })();
            return (
              <TableRow key={o.id}>
                <TableCell>
                  <Link
                    to="/orgs/$orgId"
                    params={{ orgId: o.id }}
                    className="font-medium text-primary hover:underline"
                  >
                    {o.name}
                  </Link>
                </TableCell>
                <TableCell>
                  <OrgBadge org={o} />
                </TableCell>
                <TableCell>
                  <QuotaBar used={used} limit={limit} compact />
                </TableCell>
                <TableCell className="text-sm">{o.status}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

function Keys({ orgId, canManage }: { orgId: string; canManage: boolean }) {
  const { t } = useT();
  const qc = useQueryClient();
  const { data: keys = [] } = useQuery(consoleKeysQuery(orgId));
  const [form, setForm] = useState<{
    module: "kas" | "dke" | "crypto" | "kacls";
    displayName: string;
    algorithm: string;
  }>({
    module: "kas",
    displayName: "",
    algorithm: "RSA-OAEP",
  });
  const [syncing, setSyncing] = useState(false);
  const [dkeDialog, setDkeDialog] = useState<{
    mode: "mock" | "live";
    name: string;
    payload: Record<string, unknown>;
  } | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["console", "keys", orgId] });

  async function syncFromKmaas() {
    setSyncing(true);
    try {
      const res = await consoleMutations.syncKeys(orgId);
      refresh();
      if (res.mode === "live") {
        toast.success(
          t("syncKeysDone")
            .replace("{imported}", String(res.imported))
            .replace("{updated}", String(res.updated)),
        );
      } else {
        toast.success(t("syncKeysMock").replace("{total}", String(res.total)));
      }
    } catch (x) {
      err(x);
    } finally {
      setSyncing(false);
    }
  }

  async function openDkeKey(keyId: string, name: string) {
    try {
      const res = await consoleMutations.kmaasDkeKey(orgId, keyId);
      setDkeDialog({ mode: res.mode, name, payload: res.payload });
    } catch (x) {
      err(x);
    }
  }

  async function setRotation(keyId: string, v: string) {
    try {
      await consoleMutations.setKeyRotation(orgId, keyId, v === "off" ? null : Number(v));
      refresh();
      toast.success(t("saved"));
    } catch (x) {
      err(x);
    }
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    try {
      await consoleMutations.createKey(orgId, form.module, form.displayName, form.algorithm);
      setForm({ ...form, displayName: "" });
      refresh();
      toast.success(t("saved"));
    } catch (x) {
      err(x);
    }
  }

  async function act(keyId: string, action: "rotate" | "enable" | "disable") {
    try {
      await consoleMutations.updateKey(orgId, keyId, action);
      refresh();
    } catch (x) {
      err(x);
    }
  }

  return (
    <div className="space-y-4">
      {canManage && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button size="sm" variant="outline" disabled={syncing} onClick={syncFromKmaas}>
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            {t("syncKeys")}
          </Button>
        </div>
      )}
      {canManage && (
        <form
          onSubmit={create}
          className="admin-form grid gap-3 rounded-lg border bg-card p-4 sm:flex sm:flex-wrap sm:items-end"
        >
          <div className="space-y-1">
            <Label>{t("module")}</Label>
            <Select
              value={form.module}
              onValueChange={(v) =>
                setForm({ ...form, module: v as "kas" | "dke" | "crypto" | "kacls" })
              }
            >
              <SelectTrigger className="w-28">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(["kas", "dke", "crypto", "kacls"] as const).map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex-1 space-y-1">
            <Label>{t("name")}</Label>
            <Input
              required
              value={form.displayName}
              onChange={(e) => setForm({ ...form, displayName: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label>{t("algorithm")}</Label>
            <Select
              value={form.algorithm}
              onValueChange={(v) => setForm({ ...form, algorithm: v })}
            >
              <SelectTrigger className="w-32">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["RSA-OAEP", "AES-GCM", "ECDSA"].map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button type="submit">{t("newKey")}</Button>
        </form>
      )}
      <div className="hidden rounded-lg border bg-card sm:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("name")}</TableHead>
              <TableHead>{t("module")}</TableHead>
              <TableHead>{t("algorithm")}</TableHead>
              <TableHead>{t("versions")}</TableHead>
              <TableHead>{t("autoRotation")}</TableHead>
              <TableHead>{t("status")}</TableHead>
              <TableHead className="text-right">{t("actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {keys.map((k) => (
              <TableRow key={k.id}>
                <TableCell className="font-medium">{k.display_name}</TableCell>
                <TableCell className="font-mono text-xs">{k.module}</TableCell>
                <TableCell className="font-mono text-xs">{k.algorithm}</TableCell>
                <TableCell className="font-mono">v{k.version_count}</TableCell>
                <TableCell>
                  {canManage ? (
                    <Select
                      value={k.rotation_days ? String(k.rotation_days) : "off"}
                      onValueChange={(v) => setRotation(k.id, v)}
                    >
                      <SelectTrigger className="h-8 w-28">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="off">{t("off")}</SelectItem>
                        {ROTATION_CHOICES.map((d) => (
                          <SelectItem key={d} value={String(d)}>
                            {d} {t("days")}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <span className="text-sm">
                      {k.rotation_days ? `${k.rotation_days} ${t("days")}` : t("off")}
                    </span>
                  )}
                  {rotationState(k).due && (
                    <Badge variant="destructive" className="ml-2">
                      {t("rotationDue")}
                    </Badge>
                  )}
                </TableCell>
                <TableCell>
                  <Badge variant={k.status === "active" ? "default" : "secondary"}>
                    {k.status}
                  </Badge>
                </TableCell>
                <TableCell className="space-x-2 text-right">
                  {k.module === "dke" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openDkeKey(k.id, k.display_name)}
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      {t("viewDkeKey")}
                    </Button>
                  )}
                  {canManage && (
                    <>
                      <Button size="sm" variant="outline" onClick={() => act(k.id, "rotate")}>
                        <RotateCw className="h-3.5 w-3.5" />
                        {t("rotate")}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => act(k.id, k.status === "active" ? "disable" : "enable")}
                      >
                        {k.status === "active" ? t("disable") : t("enable")}
                      </Button>
                    </>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {keys.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-muted-foreground">
                  {t("noData")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <div className="space-y-3 sm:hidden">
        {!keys.length && <p className="py-4 text-sm text-muted-foreground">{t("noData")}</p>}
        {keys.map((k) => (
          <article key={k.id} className="min-w-0 space-y-3 rounded-lg border bg-card p-4">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
              <div className="min-w-0">
                <h3 className="break-words font-medium">{k.display_name}</h3>
                <p className="mt-1 break-words font-mono text-xs text-muted-foreground">
                  {k.module} · {k.algorithm} · v{k.version_count}
                </p>
              </div>
              <Badge className="shrink-0" variant={k.status === "active" ? "default" : "secondary"}>
                {k.status}
              </Badge>
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
              <span className="min-w-0 text-sm">{t("autoRotation")}</span>
              {canManage ? (
                <Select
                  value={k.rotation_days ? String(k.rotation_days) : "off"}
                  onValueChange={(v) => setRotation(k.id, v)}
                >
                  <SelectTrigger className="w-32" aria-label={t("autoRotation")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="off">{t("off")}</SelectItem>
                    {ROTATION_CHOICES.map((d) => (
                      <SelectItem key={d} value={String(d)}>
                        {d} {t("days")}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <span className="text-sm">
                  {k.rotation_days ? `${k.rotation_days} ${t("days")}` : t("off")}
                </span>
              )}
            </div>
            {rotationState(k).due && <Badge variant="destructive">{t("rotationDue")}</Badge>}
            <div className="grid gap-2">
              {k.module === "dke" && (
                <Button variant="outline" onClick={() => openDkeKey(k.id, k.display_name)}>
                  <KeyRound className="h-4 w-4" />
                  {t("viewDkeKey")}
                </Button>
              )}
              {canManage && (
                <>
                  <Button variant="outline" onClick={() => act(k.id, "rotate")}>
                    <RotateCw className="h-4 w-4" />
                    {t("rotate")}
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => act(k.id, k.status === "active" ? "disable" : "enable")}
                  >
                    {k.status === "active" ? t("disable") : t("enable")}
                  </Button>
                </>
              )}
            </div>
          </article>
        ))}
      </div>

      <Dialog open={dkeDialog != null} onOpenChange={(open) => !open && setDkeDialog(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {t("dkePublicKeyTitle")} — {dkeDialog?.name}
              {dkeDialog && (
                <Badge variant={dkeDialog.mode === "live" ? "default" : "secondary"}>
                  {dkeDialog.mode === "live" ? t("kmaasLive") : t("kmaasSimulated")}
                </Badge>
              )}
            </DialogTitle>
          </DialogHeader>
          <pre className="max-h-96 overflow-auto rounded border bg-muted p-3 font-mono text-xs">
            {JSON.stringify(dkeDialog?.payload ?? {}, null, 2)}
          </pre>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                navigator.clipboard.writeText(JSON.stringify(dkeDialog?.payload ?? {}, null, 2));
                toast.success("OK");
              }}
            >
              <Copy className="h-4 w-4" />
              {t("copyJson")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Config({ orgId, canManage }: { orgId: string; canManage: boolean }) {
  const { data: ingestToken = "" } = useQuery({
    ...consoleIngestTokenQuery(orgId),
    enabled: canManage,
  });
  const { data: kmaasInfo } = useQuery(consoleOrgKmaasInfoQuery(orgId));
  const { t } = useT();
  const qc = useQueryClient();
  const { data: confs = [] } = useQuery(consoleConfigsQuery(orgId));
  const ingestUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/public/logs/ingest/${orgId}`
      : "";
  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-lg border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold">{t("kmaasTenantCardTitle")}</h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{t("kmaasReadOnlyBadge")}</Badge>
            {kmaasInfo && (
              <Badge variant={kmaasInfo.apiMode === "live" ? "default" : "secondary"}>
                {kmaasInfo.apiMode === "live" ? t("live") : t("mock")}
              </Badge>
            )}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">{t("kmaasTenantCardDesc")}</p>
        <div className="space-y-3 pt-1">
          <div>
            <Label>{t("sepTenant")}</Label>
            {kmaasInfo?.sepTenantId ? (
              <CopyField value={kmaasInfo.sepTenantId} />
            ) : (
              <div className="mt-1 rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                {t("kmaasNotProvisioned")}
              </div>
            )}
          </div>
          <div>
            <Label>{t("kmaasBaseUrl")}</Label>
            {kmaasInfo?.apiBaseUrl ? (
              <CopyField value={kmaasInfo.apiBaseUrl} />
            ) : (
              <div className="mt-1 rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                {t("kmaasPendingServerConfig")}
              </div>
            )}
          </div>
          <div>
            <Label>{t("kmaasTenantEndpoint")}</Label>
            {kmaasInfo?.tenantUrl ? (
              <CopyField value={kmaasInfo.tenantUrl} />
            ) : (
              <div className="mt-1 rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                {!kmaasInfo?.sepTenantId ? t("kmaasNotProvisioned") : t("kmaasPendingServerConfig")}
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="space-y-3 rounded-lg border bg-card p-4">
        <div>
          <Label>{t("ingestUrl")}</Label>
          <CopyField value={ingestUrl} />
        </div>
        {canManage && (
          <div>
            <Label>{t("ingestToken")} (Bearer / Basic password)</Label>
            <CopyField value={ingestToken} secret />
            <Button
              size="sm"
              variant="outline"
              className="mt-2"
              onClick={async () => {
                if (!window.confirm(t("rotateTokenConfirm"))) return;
                try {
                  await consoleMutations.rotateIngestToken(orgId);
                  toast.success(t("tokenRotated"));
                  qc.invalidateQueries({ queryKey: ["console", "ingest-token", orgId] });
                } catch (x) {
                  err(x);
                }
              }}
            >
              <RotateCw className="h-3.5 w-3.5" />
              {t("rotateToken")}
            </Button>
          </div>
        )}
      </div>
      {(["kas", "dke", "kacls", "logs"] as const).map((m) => (
        <ConfEditor
          key={m}
          module={m}
          initial={confs.find((c) => c.module === m)?.config ?? {}}
          disabled={!canManage}
          onSave={async (config) => {
            try {
              await consoleMutations.saveConfig(orgId, m, config);
              toast.success(t("saved"));
              qc.invalidateQueries({ queryKey: ["console", "configs", orgId] });
            } catch (x) {
              err(x);
            }
          }}
        />
      ))}
    </div>
  );
}

function ConfEditor({
  module,
  initial,
  disabled,
  onSave,
}: {
  module: string;
  initial: unknown;
  disabled: boolean;
  onSave: (c: Record<string, unknown>) => void;
}) {
  const { t } = useT();
  const [text, setText] = useState(JSON.stringify(initial, null, 2));
  useEffect(() => setText(JSON.stringify(initial, null, 2)), [initial]);
  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="mb-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <h3 className="min-w-0 break-all font-mono text-sm font-medium">admin/{module}/conf</h3>
        {!disabled && (
          <Button
            size="sm"
            onClick={() => {
              try {
                onSave(JSON.parse(text));
              } catch {
                toast.error("JSON");
              }
            }}
          >
            {t("save")}
          </Button>
        )}
      </div>
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        disabled={disabled}
        rows={6}
        className="font-mono text-xs"
      />
    </div>
  );
}

function CopyField({ value, secret = false }: { value: string; secret?: boolean }) {
  const [show, setShow] = useState(!secret);
  return (
    <div className="mt-1 flex gap-2">
      <Input
        readOnly
        value={show ? value : "•".repeat(24)}
        onFocus={() => setShow(true)}
        className="font-mono text-xs"
      />
      <Button
        type="button"
        size="icon"
        variant="outline"
        aria-label="Copy"
        onClick={() => {
          navigator.clipboard.writeText(value);
          toast.success("OK");
        }}
      >
        <Copy className="h-4 w-4" />
      </Button>
    </div>
  );
}

function Siem({ orgId, canManage }: { orgId: string; canManage: boolean }) {
  const { t } = useT();
  const qc = useQueryClient();
  const { data: dests = [] } = useQuery(consoleSiemQuery(orgId));
  const [f, setF] = useState({ name: "", kind: "webhook", endpoint: "", format: "json" });
  const [editing, setEditing] = useState<ConsoleSiemDestination | null>(null);
  const [editForm, setEditForm] = useState({
    name: "",
    kind: "webhook",
    endpoint: "",
    format: "json",
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["console", "siem", orgId] });

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!/^https:\/\//.test(f.endpoint)) {
      toast.error("https://");
      return;
    }
    try {
      await consoleMutations.addSiem(orgId, f);
      setF({ ...f, name: "", endpoint: "" });
      refresh();
      toast.success(t("saved"));
    } catch (x) {
      err(x);
    }
  }

  function openEdit(d: ConsoleSiemDestination) {
    setEditing(d);
    setEditForm({ name: d.name, kind: d.kind, endpoint: d.endpoint, format: d.format });
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    if (!/^https:\/\//.test(editForm.endpoint)) {
      toast.error("https://");
      return;
    }
    try {
      await consoleMutations.updateSiem(orgId, editing.id, editForm);
      setEditing(null);
      refresh();
      toast.success(t("siemUpdated"));
    } catch (x) {
      err(x);
    }
  }

  return (
    <div className="space-y-4">
      {canManage && (
        <form
          onSubmit={add}
          className="admin-form grid gap-3 rounded-lg border bg-card p-4 sm:flex sm:flex-wrap sm:items-end"
        >
          <div className="space-y-1">
            <Label>{t("name")}</Label>
            <Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label>{t("type")}</Label>
            <Select value={f.kind} onValueChange={(v) => setF({ ...f, kind: v })}>
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="webhook">Webhook HTTPS</SelectItem>
                <SelectItem value="splunk_hec">Splunk HEC</SelectItem>
                <SelectItem value="sentinel">Microsoft Sentinel</SelectItem>
                <SelectItem value="syslog_http">Syslog (HTTP relay)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex-1 space-y-1">
            <Label>{t("endpoint")}</Label>
            <Input
              required
              placeholder="https://"
              value={f.endpoint}
              onChange={(e) => setF({ ...f, endpoint: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label>{t("format")}</Label>
            <Select value={f.format} onValueChange={(v) => setF({ ...f, format: v })}>
              <SelectTrigger className="w-24">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="json">JSON</SelectItem>
                <SelectItem value="cef">CEF</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button type="submit">{t("addDestination")}</Button>
        </form>
      )}
      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("name")}</TableHead>
              <TableHead>{t("type")}</TableHead>
              <TableHead>{t("endpoint")}</TableHead>
              <TableHead>{t("lastSent")}</TableHead>
              <TableHead>{t("enabledLbl")}</TableHead>
              {canManage && <TableHead />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {dests.map((d) => (
              <TableRow key={d.id}>
                <TableCell className="font-medium">{d.name}</TableCell>
                <TableCell className="font-mono text-xs">
                  {d.kind} · {d.format}
                </TableCell>
                <TableCell className="max-w-xs truncate font-mono text-xs">{d.endpoint}</TableCell>
                <TableCell className="text-xs">
                  {d.last_sent_at ? new Date(d.last_sent_at).toLocaleString() : "—"}{" "}
                  {d.last_status && (
                    <Badge variant={d.last_status === "ok" ? "default" : "destructive"}>
                      {d.last_status}
                    </Badge>
                  )}
                </TableCell>
                <TableCell>
                  <Switch
                    checked={d.enabled}
                    disabled={!canManage}
                    aria-label={t("enabledLbl")}
                    onCheckedChange={async (v) => {
                      try {
                        await consoleMutations.updateSiem(orgId, d.id, { enabled: v });
                        refresh();
                        toast.success(t("siemUpdated"));
                      } catch (x) {
                        err(x);
                      }
                    }}
                  />
                </TableCell>
                {canManage && (
                  <TableCell className="flex justify-end gap-1 text-right">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        try {
                          const r = await consoleMutations.testSiem(orgId, d.id);
                          toast(r.status);
                          refresh();
                        } catch (x) {
                          err(x);
                        }
                      }}
                    >
                      {t("sendTest")}
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={t("edit")}
                      title={t("edit")}
                      onClick={() => openEdit(d)}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={t("delete")}
                      title={t("delete")}
                      onClick={async () => {
                        try {
                          await consoleMutations.deleteSiem(orgId, d.id);
                          refresh();
                        } catch (x) {
                          err(x);
                        }
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </TableCell>
                )}
              </TableRow>
            ))}
            {dests.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-muted-foreground">
                  {t("noData")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={editing != null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("editDestination")}</DialogTitle>
          </DialogHeader>
          <form onSubmit={saveEdit} className="space-y-4">
            <div className="space-y-1">
              <Label htmlFor="siem-edit-name">{t("name")}</Label>
              <Input
                id="siem-edit-name"
                required
                value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>{t("type")}</Label>
                <Select
                  value={editForm.kind}
                  onValueChange={(v) => setEditForm({ ...editForm, kind: v })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="webhook">Webhook HTTPS</SelectItem>
                    <SelectItem value="splunk_hec">Splunk HEC</SelectItem>
                    <SelectItem value="sentinel">Microsoft Sentinel</SelectItem>
                    <SelectItem value="syslog_http">Syslog (HTTP relay)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>{t("format")}</Label>
                <Select
                  value={editForm.format}
                  onValueChange={(v) => setEditForm({ ...editForm, format: v })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="json">JSON</SelectItem>
                    <SelectItem value="cef">CEF</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="siem-edit-endpoint">{t("endpoint")}</Label>
              <Input
                id="siem-edit-endpoint"
                required
                placeholder="https://"
                value={editForm.endpoint}
                onChange={(e) => setEditForm({ ...editForm, endpoint: e.target.value })}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                {t("cancel")}
              </Button>
              <Button type="submit">{t("save")}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Users({ orgId, isAdmin }: { orgId: string; isAdmin: boolean }) {
  const { t } = useT();
  const qc = useQueryClient();
  const { data } = useQuery(consoleMembersQuery(orgId));
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<OrgRole>("viewer");
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["console", "members", orgId] });
    qc.invalidateQueries({ queryKey: ["console", "me"] });
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await consoleMutations.inviteUser(orgId, email, role);
      setEmail("");
      toast.success(t("created"));
      refresh();
    } catch (x) {
      err(x);
    }
  }

  const roles: OrgRole[] = ["admin", "operator", "viewer", "auditor"];
  return (
    <div className="space-y-4">
      {isAdmin && (
        <form
          onSubmit={submit}
          className="admin-form grid gap-3 rounded-lg border bg-card p-4 sm:flex sm:flex-wrap sm:items-end"
        >
          <div className="flex-1 space-y-1">
            <Label>{t("email")}</Label>
            <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>{t("role")}</Label>
            <Select value={role} onValueChange={(v) => setRole(v as OrgRole)}>
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {roles.map((r) => (
                  <SelectItem key={r} value={r}>
                    {t(r)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button type="submit">{t("invite")}</Button>
        </form>
      )}
      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("email")}</TableHead>
              <TableHead>{t("role")}</TableHead>
              <TableHead>{t("status")}</TableHead>
              {isAdmin && <TableHead className="text-right">{t("actions")}</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {data?.members.map((m) => (
              <TableRow key={m.id ?? `${m.org_id}-${m.user_id}`}>
                <TableCell>{m.email ?? m.user_id}</TableCell>
                <TableCell>
                  {isAdmin && m.id ? (
                    <Select
                      value={m.role}
                      onValueChange={async (v) => {
                        try {
                          await consoleMutations.updateMemberRole(orgId, m.id!, v as OrgRole);
                          toast.success(t("roleUpdated"));
                          refresh();
                        } catch (x) {
                          err(x);
                        }
                      }}
                    >
                      <SelectTrigger className="h-8 w-32">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {roles.map((r) => (
                          <SelectItem key={r} value={r}>
                            {t(r)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    t(m.role)
                  )}
                </TableCell>
                <TableCell>
                  <Badge>active</Badge>
                </TableCell>
                {isAdmin && (
                  <TableCell className="text-right">
                    {m.id && (
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={t("removeMember")}
                        title={t("removeMember")}
                        onClick={async () => {
                          if (!window.confirm(t("removeMemberConfirm"))) return;
                          try {
                            await consoleMutations.removeMember(orgId, m.id!);
                            toast.success(t("memberRemoved"));
                            refresh();
                          } catch (x) {
                            err(x);
                          }
                        }}
                      >
                        <UserMinus className="h-4 w-4" />
                      </Button>
                    )}
                  </TableCell>
                )}
              </TableRow>
            ))}
            {data?.invitations.map((i) => (
              <TableRow key={i.id}>
                <TableCell>{i.email}</TableCell>
                <TableCell>{t(i.role)}</TableCell>
                <TableCell>
                  <Badge variant="outline">invited</Badge>
                </TableCell>
                {isAdmin && (
                  <TableCell className="text-right">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        if (!window.confirm(t("revokeInvitationConfirm"))) return;
                        try {
                          await consoleMutations.revokeInvitation(orgId, i.id);
                          toast.success(t("invitationRevoked"));
                          refresh();
                        } catch (x) {
                          err(x);
                        }
                      }}
                    >
                      {t("revokeInvitation")}
                    </Button>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function Audit({ orgId, isAdmin }: { orgId: string; isAdmin: boolean }) {
  const { t } = useT();
  const qc = useQueryClient();
  const { data = [] } = useQuery(consoleAuditQuery(orgId));
  const { data: siemDests = [] } = useQuery({
    ...consoleSiemQuery(orgId),
    enabled: isAdmin,
  });
  const [f, setF] = useState({ actor: "", action: "", sinceDays: "30" });
  const [sending, setSending] = useState(false);
  const enabledSiem = siemDests.filter((d) => d.enabled);
  const rows = filterAudit(
    data.map((r) => ({ ...r, actor_email: r.actor_email ?? "" })),
    {
      actor: f.actor,
      action: f.action,
      sinceDays: f.sinceDays === "all" ? null : Number(f.sinceDays),
    },
  );
  function csv() {
    const url = URL.createObjectURL(new Blob([auditToCsv(rows)], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `audit-${orgId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
  async function sendToSiem() {
    if (enabledSiem.length === 0) {
      toast.error(t("auditNoSiem"));
      return;
    }
    setSending(true);
    try {
      const since = f.sinceDays === "all" ? null : Number(f.sinceDays);
      const res = await consoleMutations.exportAuditToSiem(orgId, since);
      const failed = res.results.filter((r) => r.status !== "ok");
      if (failed.length > 0) {
        toast.error(
          `${t("auditSent")} (${res.sent}) — ${failed.map((x) => `${x.name}: ${x.status}`).join(", ")}`,
        );
      } else {
        toast.success(`${t("auditSent")} (${res.sent})`);
      }
      qc.invalidateQueries({ queryKey: ["console", "siem", orgId] });
      qc.invalidateQueries({ queryKey: ["console", "audit", orgId] });
    } catch (x) {
      err(x);
    } finally {
      setSending(false);
    }
  }
  return (
    <div className="space-y-3">
      <div className="admin-form grid gap-3 sm:flex sm:flex-wrap sm:items-end">
        <div className="space-y-1">
          <Label>{t("actor")}</Label>
          <Input
            value={f.actor}
            onChange={(e) => setF({ ...f, actor: e.target.value })}
            className="w-48"
          />
        </div>
        <div className="space-y-1">
          <Label>{t("action")}</Label>
          <Input
            value={f.action}
            onChange={(e) => setF({ ...f, action: e.target.value })}
            className="w-40"
          />
        </div>
        <div className="space-y-1">
          <Label>{t("period")}</Label>
          <Select value={f.sinceDays} onValueChange={(v) => setF({ ...f, sinceDays: v })}>
            <SelectTrigger className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {["1", "7", "30", "90"].map((d) => (
                <SelectItem key={d} value={d}>
                  {d} {t("days")}
                </SelectItem>
              ))}
              <SelectItem value="all">{t("all")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Button variant="outline" onClick={csv}>
          {t("exportCsv")}
        </Button>
        {isAdmin && enabledSiem.length > 0 && (
          <Button variant="outline" disabled={sending} onClick={sendToSiem}>
            <Send className="h-3.5 w-3.5" />
            {t("sendAuditSiem")}
          </Button>
        )}
      </div>
      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("date")}</TableHead>
              <TableHead>{t("actor")}</TableHead>
              <TableHead>{t("action")}</TableHead>
              <TableHead>{t("details")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((a) => (
              <TableRow key={a.id}>
                <TableCell className="whitespace-nowrap text-xs">
                  {new Date(a.created_at).toLocaleString()}
                </TableCell>
                <TableCell className="text-sm">{a.actor_email}</TableCell>
                <TableCell className="font-mono text-xs">{a.action}</TableCell>
                <TableCell className="max-w-md truncate font-mono text-xs">
                  {JSON.stringify(a.details)}
                </TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="text-center text-muted-foreground">
                  {t("noData")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function OrgSecurity({
  org,
  allOrgs,
  monthlyOps,
}: {
  org: ConsoleOrg;
  allOrgs: ConsoleOrg[];
  monthlyOps: Record<string, number>;
}) {
  const { t } = useT();
  const qc = useQueryClient();
  const [quotaInput, setQuotaInput] = useState(
    org.monthly_quota_ops != null ? String(org.monthly_quota_ops) : "",
  );
  useEffect(() => {
    setQuotaInput(org.monthly_quota_ops != null ? String(org.monthly_quota_ops) : "");
  }, [org.monthly_quota_ops]);

  async function saveMfa(v: boolean) {
    try {
      await consoleMutations.toggleMfa(org.id, v);
      toast.success(t("saved"));
      qc.invalidateQueries({ queryKey: ["console", "org", org.id] });
      qc.invalidateQueries({ queryKey: ["console", "orgs"] });
    } catch (x) {
      err(x);
    }
  }

  async function saveQuota(next: number | null) {
    try {
      await consoleMutations.updateQuota(org.id, next);
      toast.success(t("quotaSaved"));
      qc.invalidateQueries({ queryKey: ["console", "org", org.id] });
      qc.invalidateQueries({ queryKey: ["console", "orgs"] });
      qc.invalidateQueries({ queryKey: ["console", "monthly-ops"] });
    } catch (x) {
      err(x);
    }
  }

  async function saveApiMode(next: ApiMode) {
    try {
      await consoleMutations.updateApiMode(org.id, next);
      toast.success(t("apiModeUpdated"));
      qc.invalidateQueries({ queryKey: ["console", "org", org.id] });
      qc.invalidateQueries({ queryKey: ["console", "orgs"] });
      qc.invalidateQueries({ queryKey: ["console", "audit", org.id] });
    } catch (x) {
      err(x);
    }
  }

  const isCustomer = org.kind === "customer";
  const childCustomerIds = isCustomer ? [org.id] : descendants(allOrgs, org.id);
  const childCustomers = allOrgs.filter((o) => childCustomerIds.includes(o.id));
  const aggUsed = childCustomerIds.reduce((sum, id) => sum + (monthlyOps[id] ?? 0), 0);
  const aggQuotas = childCustomers
    .map((c) => c.monthly_quota_ops)
    .filter((q): q is number => q != null && q > 0);
  const aggLimit = aggQuotas.length > 0 ? aggQuotas.reduce((a, b) => a + b, 0) : null;

  return (
    <div className="space-y-4">
      <div className="space-y-4 rounded-lg border bg-card p-4">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
          <div className="min-w-0">
            <Label>{t("mfaRequired")}</Label>
            <p className="text-xs text-muted-foreground">{t("mfaInheritHelp")}</p>
          </div>
          <Switch checked={org.mfa_required} onCheckedChange={saveMfa} />
        </div>
        {isCustomer && (
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
            <div className="min-w-0">
              <Label>{t("apiMode")}</Label>
              <p className="text-xs text-muted-foreground">{t("apiModeHelp")}</p>
            </div>
            <Select value={org.api_mode} onValueChange={(v) => saveApiMode(v as ApiMode)}>
              <SelectTrigger className="w-32" aria-label={t("apiMode")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="mock">{t("mock")}</SelectItem>
                <SelectItem value="live">{t("live")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      <div className="space-y-3 rounded-lg border bg-card p-4">
        <div>
          <h3 className="text-sm font-semibold">{t("monthlyQuota")}</h3>
          <p className="text-xs text-muted-foreground">{t("quotaSoftNote")}</p>
        </div>
        {isCustomer ? (
          <>
            <QuotaBar used={monthlyOps[org.id] ?? 0} limit={org.monthly_quota_ops} />
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = quotaInput.trim();
                if (!trimmed) {
                  saveQuota(null);
                  return;
                }
                const parsed = Number(trimmed);
                if (!Number.isInteger(parsed) || parsed <= 0) {
                  toast.error(t("quotaPlaceholder"));
                  return;
                }
                saveQuota(parsed);
              }}
            >
              <div className="min-w-48 flex-1 space-y-1">
                <Label htmlFor="org-quota-input" className="text-xs">
                  {t("monthlyQuotaOps")}
                </Label>
                <Input
                  id="org-quota-input"
                  type="number"
                  min={1}
                  step={1}
                  placeholder={t("quotaPlaceholder")}
                  value={quotaInput}
                  onChange={(e) => setQuotaInput(e.target.value)}
                />
              </div>
              <Button type="submit">{t("save")}</Button>
              {org.monthly_quota_ops != null && (
                <Button type="button" variant="outline" onClick={() => saveQuota(null)}>
                  {t("quotaClear")}
                </Button>
              )}
            </form>
          </>
        ) : (
          <QuotaBar used={aggUsed} limit={aggLimit} />
        )}
      </div>
    </div>
  );
}
