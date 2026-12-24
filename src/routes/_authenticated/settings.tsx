import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useAuthMode } from "@/lib/auth-mode";
import { useT } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LangSwitch } from "@/components/LangSwitch";
import { LogOut, RotateCcw } from "lucide-react";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { title: "Paramètres — SEP Console" },
      { name: "description", content: "Compte, sécurité et langue." },
      { property: "og:title", content: "Paramètres — SEP Console" },
      { property: "og:description", content: "Paramètres du compte SEP Console." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const { t } = useT();
  const { mode, user, exit, resetDemo } = useAuthMode();
  const qc = useQueryClient();
  const navigate = useNavigate();

  async function handleExit() {
    await qc.cancelQueries();
    qc.clear();
    await exit();
    navigate({ to: "/auth", replace: true });
  }

  function handleReset() {
    resetDemo();
    qc.invalidateQueries({ queryKey: ["console"] });
  }

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-semibold">{t("settings")}</h1>
      <section className="space-y-3 rounded-lg border bg-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-medium">{t("account")}</h2>
          <Badge variant={mode === "demo" ? "outline" : "secondary"}>
            {mode === "demo" ? t("demo") : "Google"}
          </Badge>
        </div>
        <div className="space-y-1 text-sm">
          {user?.displayName && <div className="font-medium">{user.displayName}</div>}
          <div className="font-mono text-muted-foreground">{user?.email}</div>
        </div>
        <p className="text-sm text-muted-foreground">
          {mode === "demo" ? t("demoSession") : t("authManagedByGoogle")}
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          {mode === "demo" && (
            <Button variant="outline" size="sm" onClick={handleReset}>
              <RotateCcw className="h-4 w-4" />
              {t("resetDemo")}
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={handleExit}>
            <LogOut className="h-4 w-4" />
            {mode === "demo" ? t("exitDemo") : t("signOut")}
          </Button>
        </div>
      </section>
      <section className="flex items-center justify-between rounded-lg border bg-card p-6">
        <h2 className="font-medium">{t("language")}</h2>
        <LangSwitch />
      </section>
      <section className="rounded-lg border bg-card p-6">
        <h2 className="font-medium">{t("deploy")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("deployHelp")}</p>
      </section>
    </div>
  );
}
