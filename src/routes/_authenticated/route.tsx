import { createFileRoute, Outlet, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Logo } from "@/components/Logo";
import { LangSwitch } from "@/components/LangSwitch";
import { useT } from "@/lib/i18n";
import { useAuthMode } from "@/lib/auth-mode";
import { consoleMeQuery, consoleMonthlyOpsQuery, consoleOrgsQuery } from "@/lib/console-api";
import { quotaState } from "@/lib/quota-rules";
import { LayoutDashboard, Settings, LogOut, Building2, Menu, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ConsoleWizardProvider } from "@/components/ConsoleWizards";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  component: Shell,
});

function Shell() {
  const { t } = useT();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { mode, user, exit, resetDemo } = useAuthMode();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (mode === "signed_out") {
      navigate({ to: "/auth", replace: true });
    }
  }, [mode, navigate]);

  const enabled = mode === "firebase" || mode === "demo";
  const { data: me } = useQuery({ ...consoleMeQuery, enabled });
  const { data: orgs = [] } = useQuery({ ...consoleOrgsQuery, enabled });
  const customerIds = orgs.filter((o) => o.kind === "customer").map((o) => o.id);
  const { data: monthlyOps = {} } = useQuery({
    ...consoleMonthlyOpsQuery(customerIds),
    enabled: enabled && customerIds.length > 0,
  });

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await exit();
    navigate({ to: "/auth", replace: true });
  }

  function handleResetDemo() {
    resetDemo();
    qc.invalidateQueries({ queryKey: ["console"] });
  }

  if (mode === "loading" || mode === "signed_out") return null;

  const nav =
    "flex items-center gap-2 rounded px-3 py-2 text-sm hover:bg-sidebar-accent hover:text-sidebar-accent-foreground";
  const navigation = (
    <>
      <Link
        to="/dashboard"
        onClick={() => setMenuOpen(false)}
        className="px-2 text-sidebar-accent-foreground"
      >
        <Logo />
      </Link>
      <nav aria-label={t("menu")} className="mt-8 space-y-1">
        <Link
          to="/dashboard"
          onClick={() => setMenuOpen(false)}
          className={nav}
          activeProps={{ className: "bg-sidebar-accent text-sidebar-accent-foreground" }}
        >
          <LayoutDashboard className="h-4 w-4 shrink-0" />
          {t("dashboard")}
        </Link>
        <Link
          to="/settings"
          onClick={() => setMenuOpen(false)}
          className={nav}
          activeProps={{ className: "bg-sidebar-accent text-sidebar-accent-foreground" }}
        >
          <Settings className="h-4 w-4 shrink-0" />
          {t("settings")}
        </Link>
      </nav>
      <div className="mt-6 px-3 text-xs uppercase tracking-wider opacity-60">
        {t("organizations")}
      </div>
      <div className="mt-2 min-h-0 flex-1 space-y-0.5 overflow-y-auto">
        {orgs.map((o) => {
          const qLevel =
            o.kind === "customer"
              ? quotaState(monthlyOps[o.id] ?? 0, o.monthly_quota_ops).level
              : "none";
          return (
            <Link
              key={o.id}
              to="/orgs/$orgId"
              params={{ orgId: o.id }}
              onClick={() => setMenuOpen(false)}
              className={`${nav} min-h-11 ${o.kind === "customer" ? "pl-6" : ""}`}
              activeProps={{ className: "bg-sidebar-accent text-sidebar-accent-foreground" }}
            >
              <Building2 className="h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{o.name}</span>
              {qLevel === "exceeded" && (
                <span
                  aria-label={t("quotaExceeded")}
                  className="h-2 w-2 shrink-0 rounded-full bg-destructive"
                />
              )}
              {qLevel === "warning" && (
                <span
                  aria-label={t("quotaWarning")}
                  className="h-2 w-2 shrink-0 rounded-full bg-warning"
                />
              )}
            </Link>
          );
        })}
      </div>
      <div className="mt-4 shrink-0 space-y-3 border-t border-sidebar-border pt-4">
        <div className="truncate px-2 font-mono text-xs">{me?.user.email ?? user?.email}</div>
        <div className="flex items-center justify-between px-2">
          <LangSwitch />
          <Button
            variant="ghost"
            size="icon"
            onClick={signOut}
            aria-label={t("signOut")}
            title={t("signOut")}
          >
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </>
  );

  return (
    <ConsoleWizardProvider>
      <div className="flex min-h-screen">
        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col bg-sidebar p-4 text-sidebar-foreground md:flex">
          {navigation}
        </aside>
        <main className="min-w-0 flex-1">
          <header className="mobile-header sticky top-0 z-40 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b bg-background px-4 py-3 md:hidden">
            <Link to="/dashboard" className="min-w-0">
              <Logo />
            </Link>
            <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
              <SheetTrigger asChild>
                <Button variant="outline" size="icon" className="shrink-0" aria-label={t("menu")}>
                  <Menu />
                </Button>
              </SheetTrigger>
              <SheetContent
                side="left"
                aria-describedby={undefined}
                className="mobile-navigation flex w-[min(88vw,22rem)] flex-col bg-sidebar p-4 text-sidebar-foreground"
              >
                <SheetTitle className="sr-only">{t("menu")}</SheetTitle>
                {navigation}
              </SheetContent>
            </Sheet>
          </header>
          {mode === "demo" && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-warning/40 bg-warning/15 px-4 py-2 text-xs sm:px-6">
              <span>
                <strong>{t("demoModeBanner")}</strong> {t("signInToPersist")}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={handleResetDemo}
                >
                  <RotateCcw className="h-3 w-3" />
                  {t("resetDemo")}
                </Button>
                <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={signOut}>
                  {t("exitDemo")}
                </Button>
              </div>
            </div>
          )}
          <div className="admin-content mx-auto max-w-6xl px-4 py-6 sm:p-6 md:p-10">
            <Outlet />
          </div>
        </main>
      </div>
    </ConsoleWizardProvider>
  );
}
