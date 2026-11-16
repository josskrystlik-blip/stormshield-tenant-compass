import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { meQuery, orgsQuery } from "@/lib/queries";
import { useT } from "@/lib/i18n";
import { CreateOrgDialog } from "@/components/CreateOrgDialog";
import { OrgBadge } from "@/components/OrgBadge";
import { UsagePanel } from "@/components/UsagePanel";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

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

function Dashboard() {
  const { t } = useT();
  const { data: me } = useQuery(meQuery);
  const { data: allOrgs = [] } = useQuery(orgsQuery);
  const adminOf = new Set(me?.memberships.filter((m) => m.role === "admin").map((m) => m.org_id));
  // Parents where user can create children: platform/partner orgs they administer (directly or via ancestor)
  const memberOf = new Set(me?.memberships.map((m) => m.org_id));
  const isPlatformMember = allOrgs.some((o) => o.kind === "platform" && memberOf.has(o.id));
  // The shared demo tenant is readable by everyone, but it must not pollute a new partner's own (blank) workspace.
  const demoOrg = allOrgs.find((o) => o.is_demo && o.kind === "customer");
  const orgs = isPlatformMember ? allOrgs : allOrgs.filter((o) => !o.is_demo || memberOf.has(o.id));
  const isPlatformAdmin = orgs.some((o) => o.kind === "platform" && adminOf.has(o.id));
  const parents = orgs.filter(
    (o) => o.kind !== "customer" && (adminOf.has(o.id) || isPlatformAdmin),
  );
  const customers = orgs.filter((o) => o.kind === "customer");
  const byId = new Map(orgs.map((o) => [o.id, o]));

  if (me && me.memberships.length === 0) {
    return (
      <div className="rounded-lg border bg-card p-8">
        <h1 className="text-xl font-semibold">{t("welcome")}</h1>
        <p className="mt-2 text-muted-foreground">{t("noOrg")}</p>
      </div>
    );
  }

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
              className="text-sm text-primary hover:underline"
            >
              {t("viewDemo")}
            </Link>
          )}
          <CreateOrgDialog
            parents={parents.map((p) => ({ id: p.id, name: p.name, kind: p.kind }))}
          />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          [t("partners"), orgs.filter((o) => o.kind === "partner").length],
          [t("customers"), customers.filter((o) => !o.is_test && !o.is_demo).length],
          [t("test"), customers.filter((o) => o.is_test).length],
          [t("demo"), customers.filter((o) => o.is_demo).length],
        ].map(([l, n]) => (
          <div key={l as string} className="rounded-lg border bg-card p-4">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">{l}</div>
            <div className="mt-1 font-mono text-2xl font-semibold">{n}</div>
          </div>
        ))}
      </div>
      <UsagePanel orgIds={customers.map((c) => c.id)} compact />
      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("name")}</TableHead>
              <TableHead>{t("type")}</TableHead>
              <TableHead>{t("partner")}</TableHead>
              <TableHead>{t("apiMode")}</TableHead>
              <TableHead>{t("expires")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {orgs
              .filter((o) => o.kind !== "platform")
              .map((o) => (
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
                  <TableCell className="font-mono text-xs">
                    {o.kind === "customer" ? t(o.api_mode) : "—"}
                  </TableCell>
                  <TableCell className="text-sm">
                    {o.expires_at ? new Date(o.expires_at).toLocaleDateString() : "—"}
                  </TableCell>
                </TableRow>
              ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
