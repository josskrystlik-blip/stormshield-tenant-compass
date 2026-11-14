import { createFileRoute, Outlet, redirect, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Logo } from "@/components/Logo";
import { LangSwitch } from "@/components/LangSwitch";
import { useT } from "@/lib/i18n";
import { meQuery, orgsQuery } from "@/lib/queries";
import { LayoutDashboard, Settings, LogOut, Building2 } from "lucide-react";
import { MfaChallenge } from "@/components/MfaChallenge";
import { mfaRequiredFor } from "@/lib/security-rules";
import { useLocation } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
  },
  component: Shell,
});

function Shell() {
  const { t } = useT();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: me } = useQuery(meQuery);
  const { data: orgs } = useQuery(orgsQuery);
  const location = useLocation();
  const [aal, setAal] = useState<"ok" | "challenge" | "loading">("loading");

  useEffect(() => {
    supabase.auth.mfa.getAuthenticatorAssuranceLevel().then(({ data }) => {
      setAal(
        data && data.nextLevel === "aal2" && data.currentLevel !== "aal2" ? "challenge" : "ok",
      );
    });
  }, []);

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  if (aal === "loading") return null;
  if (aal === "challenge") return <MfaChallenge onDone={() => setAal("ok")} />;

  const mfaRequired = mfaRequiredFor(me?.memberships.map((m) => m.org_id) ?? [], orgs ?? []);
  const mfaMissing =
    mfaRequired && me?.user.factors?.filter((f) => f.status === "verified").length === 0;
  const blocked = mfaMissing && location.pathname !== "/settings";

  const nav =
    "flex items-center gap-2 rounded px-3 py-2 text-sm hover:bg-sidebar-accent hover:text-sidebar-accent-foreground";
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col bg-sidebar p-4 text-sidebar-foreground md:flex">
        <Link to="/dashboard" className="px-2 text-sidebar-accent-foreground">
          <Logo />
        </Link>
        <nav className="mt-8 space-y-1">
          <Link
            to="/dashboard"
            className={nav}
            activeProps={{ className: "bg-sidebar-accent text-sidebar-accent-foreground" }}
          >
            <LayoutDashboard className="h-4 w-4" />
            {t("dashboard")}
          </Link>
          <Link
            to="/settings"
            className={nav}
            activeProps={{ className: "bg-sidebar-accent text-sidebar-accent-foreground" }}
          >
            <Settings className="h-4 w-4" />
            {t("settings")}
          </Link>
        </nav>
        <div className="mt-6 px-3 text-xs uppercase tracking-wider opacity-60">
          {t("organizations")}
        </div>
        <div className="mt-2 flex-1 space-y-0.5 overflow-auto">
          {orgs
            ?.filter((o) => o.kind !== "platform")
            .map((o) => (
              <Link
                key={o.id}
                to="/orgs/$orgId"
                params={{ orgId: o.id }}
                className={`${nav} py-1.5 ${o.kind === "customer" ? "pl-6" : ""}`}
                activeProps={{ className: "bg-sidebar-accent text-sidebar-accent-foreground" }}
              >
                <Building2 className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{o.name}</span>
              </Link>
            ))}
        </div>
        <div className="mt-4 space-y-3 border-t border-sidebar-border pt-4">
          <div className="truncate px-2 font-mono text-xs">{me?.user.email}</div>
          <div className="flex items-center justify-between px-2">
            <LangSwitch />
            <button
              onClick={signOut}
              aria-label={t("signOut")}
              className="hover:text-sidebar-accent-foreground"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1">
        {mfaMissing && (
          <div className="bg-warning/20 px-6 py-2 text-sm">
            {t("mfaMandatory")} —{" "}
            <Link to="/settings" className="font-medium underline">
              {t("mfaEnable")}
            </Link>
          </div>
        )}
        <div className="mx-auto max-w-6xl p-6 md:p-10">
          {blocked ? (
            <p className="py-10 text-center text-sm text-muted-foreground">{t("mfaBlocked")}</p>
          ) : (
            <Outlet />
          )}
        </div>
      </main>
    </div>
  );
}
