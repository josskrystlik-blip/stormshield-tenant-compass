import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  consoleMeQuery,
  consoleMonthlyOpsQuery,
  consoleMutations,
  consoleOrgsQuery,
} from "@/lib/console-api";
import { useT } from "@/lib/i18n";
import { CreateOrgDialog } from "@/components/CreateOrgDialog";
import { useConsoleWizards } from "@/components/ConsoleWizards";
import { GeoFlowMap } from "@/components/GeoFlowMap";
import { MonthlyReportPanel } from "@/components/MonthlyReportPanel";
import { OrgBadge } from "@/components/OrgBadge";
import { QuotaBadge, QuotaBar } from "@/components/QuotaBadge";
import { UsagePanel } from "@/components/UsagePanel";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { quotaState, summarizePartnerQuotas } from "@/lib/quota-rules";
import { expiryState } from "@/lib/tenant-lifecycle";
import { Activity, AlertTriangle, Compass, RefreshCw, Search, ShieldAlert } from "lucide-react";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Tableau de bord — SEP Console" },
      { name: "description", content: "Vue d'ensemble des organisations et de la consommation." },
      { property: "og:title", content: "Tableau de bord — SEP Console" },
      { property: "og:description", content: "Vue d'ensemble SEP Console." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Dashboard,
});

type OrgFilter = "all" | "warning" | "exceeded" | "test" | "partners";

function Dashboard() {
  const { t } = useT();
  const qc = useQueryClient();
  const { briefing, openOnboarding, openBriefing } = useConsoleWizards();
  const { data: me } = useQuery(consoleMeQuery);
  const { data: allOrgs = [] } = useQuery(consoleOrgsQuery);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<OrgFilter>("all");
  const [newPartnerName, setNewPartnerName] = useState("");
  const [creatingPartner, setCreatingPartner] = useState(false);
  const [kmaasCheck, setKmaasCheck] = useState<{
    mode: "mock" | "live";
    ok: boolean;
    payload: Record<string, unknown>;
  } | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);

  const adminOf = new Set(me?.memberships.filter((m) => m.role === "admin").map((m) => m.org_id));
  const memberOf = new Set(me?.memberships.map((m) => m.org_id));
  const isPlatformMember = allOrgs.some((o) => o.kind === "platform" && memberOf.has(o.id));
  const demoOrg = allOrgs.find((o) => o.is_demo && o.kind === "customer");
  const orgs = isPlatformMember ? allOrgs : allOrgs.filter((o) => !o.is_demo || memberOf.has(o.id));
  const isPlatformAdmin = orgs.some((o) => o.kind === "platform" && adminOf.has(o.id));
  const parents = orgs.filter(
    (o) => o.kind !== "customer" && (adminOf.has(o.id) || isPlatformAdmin),
  );
  const partners = useMemo(() => orgs.filter((o) => o.kind === "partner"), [orgs]);
  const customers = useMemo(() => orgs.filter((o) => o.kind === "customer"), [orgs]);
  const customerIds = useMemo(() => customers.map((c) => c.id), [customers]);
  const { data: monthlyOps = {} } = useQuery({
    ...consoleMonthlyOpsQuery(customerIds),
    enabled: customerIds.length > 0,
  });
  const byId = useMemo(() => new Map(orgs.map((o) => [o.id, o])), [orgs]);

  const partnerSummaries = useMemo(() => {
    const isSoon = (c: { is_test: boolean; expires_at: string | null; status: string }) => {
      const p = expiryState(c).phase;
      return p === "soon" || p === "expired";
    };
    return partners
      .map((p) => {
        const kids = customers.filter((c) => c.parent_id === p.id);
        return {
          partner: p,
          summary: summarizePartnerQuotas(p.id, kids, monthlyOps, isSoon),
        };
      })
      .sort((a, b) => {
        const rank = { exceeded: 3, warning: 2, ok: 1, none: 0 };
        const diff = rank[b.summary.worstLevel] - rank[a.summary.worstLevel];
        return diff !== 0 ? diff : b.summary.usedOps - a.summary.usedOps;
      });
  }, [partners, customers, monthlyOps]);

  const partnerSummaryById = useMemo(
    () => new Map(partnerSummaries.map((item) => [item.partner.id, item.summary])),
    [partnerSummaries],
  );

  const alertedCustomers = useMemo(
    () =>
      customers
        .map((c) => ({
          org: c,
          quota: quotaState(monthlyOps[c.id] ?? 0, c.monthly_quota_ops),
        }))
        .filter((x) => x.quota.level === "warning" || x.quota.level === "exceeded")
        .sort((a, b) => (b.quota.ratio ?? 0) - (a.quota.ratio ?? 0)),
    [customers, monthlyOps],
  );

  const filteredOrgs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orgs
      .filter((o) => o.kind !== "platform")
      .filter((o) => {
        if (filter === "partners") return o.kind === "partner";
        if (filter === "test") return o.is_test;
        if (filter === "warning") {
          if (o.kind === "customer") {
            const lvl = quotaState(monthlyOps[o.id] ?? 0, o.monthly_quota_ops).level;
            return lvl === "warning" || lvl === "exceeded";
          }
          const ps = partnerSummaryById.get(o.id);
          return ps != null && (ps.worstLevel === "warning" || ps.worstLevel === "exceeded");
        }
        if (filter === "exceeded") {
          if (o.kind === "customer") {
            return quotaState(monthlyOps[o.id] ?? 0, o.monthly_quota_ops).level === "exceeded";
          }
          return partnerSummaryById.get(o.id)?.worstLevel === "exceeded";
        }
        return true;
      })
      .filter((o) => {
        if (!q) return true;
        const parentName = o.parent_id ? (byId.get(o.parent_id)?.name ?? "") : "";
        return (
          o.name.toLowerCase().includes(q) ||
          parentName.toLowerCase().includes(q) ||
          (o.contact_email ?? "").toLowerCase().includes(q)
        );
      });
  }, [orgs, filter, search, monthlyOps, partnerSummaryById, byId]);

  if (me && me.memberships.length === 0) {
    return (
      <div className="max-w-lg space-y-5 rounded-lg border bg-card p-8">
        <div>
          <h1 className="text-xl font-semibold">{t("welcome")}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{t("createPartnerWorkspaceHelp")}</p>
        </div>
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const trimmed = newPartnerName.trim();
            if (trimmed.length < 2) return;
            setCreatingPartner(true);
            try {
              await consoleMutations.createSelfPartner(trimmed);
              setNewPartnerName("");
              toast.success(t("partnerWorkspaceCreated"));
              await qc.invalidateQueries({ queryKey: ["console"] });
            } catch (x) {
              toast.error(x instanceof Error ? x.message : String(x));
            } finally {
              setCreatingPartner(false);
            }
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="self-partner-name">{t("partnerName")}</Label>
            <Input
              id="self-partner-name"
              required
              minLength={2}
              maxLength={120}
              placeholder={t("partnerNamePlaceholder")}
              value={newPartnerName}
              onChange={(e) => setNewPartnerName(e.target.value)}
            />
          </div>
          <Button type="submit" disabled={creatingPartner}>
            {t("createPartnerWorkspace")}
          </Button>
        </form>
      </div>
    );
  }

  const filterButtons: { id: OrgFilter; label: string }[] = [
    { id: "all", label: t("allOrgs") },
    { id: "warning", label: t("filterWarning") },
    { id: "exceeded", label: t("filterExceeded") },
    { id: "test", label: t("filterTest") },
    { id: "partners", label: t("filterPartners") },
  ];

  return (
    <div className="space-y-8">
      <div className="grid min-w-0 gap-4 sm:flex sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
            {t("dashboard")}
          </p>
          <h1 className="text-2xl font-semibold">{t("welcome")}</h1>
        </div>
        <div className="grid gap-3 sm:flex sm:items-center">
          {demoOrg && !orgs.includes(demoOrg) && (
            <Link
              to="/orgs/$orgId"
              params={{ orgId: demoOrg.id }}
              className="text-sm text-primary hover:underline whitespace-nowrap"
            >
              {t("viewDemo")}
            </Link>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() => openOnboarding(0)}
            className="whitespace-nowrap shrink-0"
          >
            <Compass className="h-4 w-4" />
            {t("wizOnboardingLaunch")}
          </Button>
          <CreateOrgDialog
            parents={parents.map((p) => ({ id: p.id, name: p.name, kind: p.kind }))}
          />
        </div>
      </div>

      {briefing && briefing.activeItems.length > 0 && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3.5 print:hidden">
          <div className="flex min-w-0 items-center gap-3">
            <ShieldAlert
              className={`h-5 w-5 shrink-0 ${
                briefing.summary.criticalCount > 0 ? "text-destructive" : "text-warning"
              }`}
            />
            <div className="min-w-0">
              <div className="text-sm font-medium">{t("wizBriefingTitle")}</div>
              <p className="text-xs text-muted-foreground tabular-nums">
                {t("wizBriefingBannerText")
                  .replace("{count}", String(briefing.summary.activeCount))
                  .replace("{customers}", String(briefing.summary.impactedCustomersCount))
                  .replace("{partners}", String(briefing.summary.impactedPartnersCount))}
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={openBriefing}
            className="whitespace-nowrap shrink-0"
          >
            {t("wizBriefingOpenBtn")}
          </Button>
        </section>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border bg-card p-4">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">
            {t("partners")}
          </div>
          <div className="mt-1 font-mono text-2xl font-semibold">{partners.length}</div>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">
            {t("customers")}
          </div>
          <div className="mt-1 font-mono text-2xl font-semibold">
            {customers.filter((o) => !o.is_test && !o.is_demo).length}
          </div>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">{t("test")}</div>
          <div className="mt-1 font-mono text-2xl font-semibold">
            {customers.filter((o) => o.is_test).length}
          </div>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">
            {t("alertsActive")}
          </div>
          <div
            className={`mt-1 font-mono text-2xl font-semibold ${
              alertedCustomers.some((a) => a.quota.level === "exceeded")
                ? "text-destructive"
                : alertedCustomers.length > 0
                  ? "text-warning"
                  : ""
            }`}
          >
            {alertedCustomers.length}
          </div>
        </div>
      </div>

      {allOrgs.length > 0 && (
        <section className="rounded-lg border bg-card p-4 sm:p-5 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Activity className="h-4 w-4 text-primary" />
                <h2 className="text-sm font-semibold">{t("globalKmaasHealth")}</h2>
                {kmaasCheck && (
                  <Badge variant={kmaasCheck.mode === "live" ? "default" : "secondary"}>
                    {kmaasCheck.mode === "live" ? t("kmaasLive") : t("kmaasSimulated")}
                  </Badge>
                )}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{t("globalKmaasHealthDesc")}</p>
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={checkingHealth}
              onClick={async () => {
                const probeId = customers.find((c) => c.api_mode === "live")?.id ?? allOrgs[0]?.id;
                if (!probeId) return;
                setCheckingHealth(true);
                try {
                  const res = await consoleMutations.kmaasHealth(probeId);
                  setKmaasCheck(res);
                } catch (x) {
                  toast.error(x instanceof Error ? x.message : String(x));
                } finally {
                  setCheckingHealth(false);
                }
              }}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkingHealth ? "animate-spin" : ""}`} />
              {t("kmaasCheck")}
            </Button>
          </div>
          {kmaasCheck && (
            <pre className="mt-3 max-h-32 overflow-auto rounded border bg-muted p-2.5 font-mono text-xs">
              {JSON.stringify(kmaasCheck.payload, null, 2)}
            </pre>
          )}
        </section>
      )}

      <section className="rounded-lg border bg-card p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-warning" />
            <h2 className="text-sm font-semibold">{t("quotaAlertsTitle")}</h2>
          </div>
          <span className="text-xs text-muted-foreground">{t("quotaSoftNote")}</span>
        </div>
        {alertedCustomers.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("quotaAlertsEmpty")}</p>
        ) : (
          <div className="divide-y divide-border">
            {alertedCustomers.map(({ org, quota }) => (
              <div
                key={org.id}
                className="grid gap-3 py-3 sm:grid-cols-[minmax(0,1fr)_14rem_auto] sm:items-center"
              >
                <div className="min-w-0">
                  <Link
                    to="/orgs/$orgId"
                    params={{ orgId: org.id }}
                    className="font-medium text-primary hover:underline"
                  >
                    {org.name}
                  </Link>
                  {org.parent_id && (
                    <div className="text-xs text-muted-foreground">
                      {byId.get(org.parent_id)?.name}
                    </div>
                  )}
                </div>
                <QuotaBar used={quota.used} limit={quota.limit} compact />
                <div className="flex justify-start sm:justify-end">
                  <QuotaBadge level={quota.level} percent={quota.percent} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {partnerSummaries.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            {t("partnerOverview")}
          </h2>
          <div className="rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("partner")}</TableHead>
                  <TableHead>{t("customers")}</TableHead>
                  <TableHead>{t("test")}</TableHead>
                  <TableHead>{t("expiringSoon")}</TableHead>
                  <TableHead className="min-w-44">{t("opsThisMonth")}</TableHead>
                  <TableHead>{t("worstAlert")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {partnerSummaries.map(({ partner, summary }) => {
                  const pState = quotaState(summary.usedOps, summary.totalQuotaOps);
                  return (
                    <TableRow key={partner.id}>
                      <TableCell>
                        <Link
                          to="/orgs/$orgId"
                          params={{ orgId: partner.id }}
                          className="font-medium text-primary hover:underline"
                        >
                          {partner.name}
                        </Link>
                      </TableCell>
                      <TableCell className="font-mono text-sm">{summary.customerCount}</TableCell>
                      <TableCell className="font-mono text-sm">{summary.testCount}</TableCell>
                      <TableCell className="font-mono text-sm">
                        {summary.expiringSoonCount > 0 ? (
                          <span className="font-semibold text-warning">
                            {summary.expiringSoonCount}
                          </span>
                        ) : (
                          0
                        )}
                      </TableCell>
                      <TableCell>
                        <QuotaBar used={summary.usedOps} limit={summary.totalQuotaOps} compact />
                      </TableCell>
                      <TableCell>
                        <QuotaBadge
                          level={summary.worstLevel}
                          percent={summary.worstLevel === "none" ? null : pState.percent}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </section>
      )}

      <GeoFlowMap
        orgIds={customerIds}
        customers={[...customers]
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((c) => ({ id: c.id, name: c.name }))}
      />

      <UsagePanel orgIds={customerIds} compact />

      <MonthlyReportPanel orgs={orgs} />

      <section className="space-y-3 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("searchOrgs")}
              className="pl-8"
              aria-label={t("searchOrgs")}
            />
          </div>
          <div className="flex flex-wrap gap-1.5" role="group">
            {filterButtons.map((btn) => (
              <Button
                key={btn.id}
                size="sm"
                variant={filter === btn.id ? "default" : "outline"}
                onClick={() => setFilter(btn.id)}
              >
                {btn.label}
              </Button>
            ))}
          </div>
        </div>
        <div className="rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("name")}</TableHead>
                <TableHead>{t("type")}</TableHead>
                <TableHead>{t("partner")}</TableHead>
                <TableHead className="min-w-44">{t("monthlyQuotaOps")}</TableHead>
                <TableHead>{t("apiMode")}</TableHead>
                <TableHead>{t("expires")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredOrgs.map((o) => {
                const ps = o.kind === "partner" ? partnerSummaryById.get(o.id) : undefined;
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
                    <TableCell className="text-muted-foreground">
                      {o.parent_id ? byId.get(o.parent_id)?.name : "—"}
                    </TableCell>
                    <TableCell>
                      {o.kind === "customer" ? (
                        <QuotaBar
                          used={monthlyOps[o.id] ?? 0}
                          limit={o.monthly_quota_ops}
                          compact
                        />
                      ) : ps ? (
                        <QuotaBar used={ps.usedOps} limit={ps.totalQuotaOps} compact />
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {o.kind === "customer" ? t(o.api_mode) : "—"}
                    </TableCell>
                    <TableCell className="text-sm">
                      {o.expires_at ? new Date(o.expires_at).toLocaleDateString() : "—"}
                    </TableCell>
                  </TableRow>
                );
              })}
              {filteredOrgs.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="py-6 text-center text-muted-foreground">
                    {t("noMatchingOrgs")}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </section>
    </div>
  );
}
