import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { useAuthMode } from "@/lib/auth-mode";
import {
  consoleKmaasConfigStatusQuery,
  consoleMeQuery,
  consoleMutations,
  consoleOrgsQuery,
} from "@/lib/console-api";
import { useConsoleWizards } from "@/components/ConsoleWizards";
import { useT } from "@/lib/i18n";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LangSwitch } from "@/components/LangSwitch";
import {
  CheckCircle2,
  Compass,
  LogOut,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldAlert,
  XCircle,
} from "lucide-react";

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
  const { briefing, openOnboarding, openBriefing } = useConsoleWizards();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: me } = useQuery(consoleMeQuery);
  const { data: orgs = [] } = useQuery(consoleOrgsQuery);

  const isPlatformAdmin = useMemo(() => {
    if (!me) return false;
    const platformIds = new Set(orgs.filter((o) => o.kind === "platform").map((o) => o.id));
    return me.memberships.some((m) => m.role === "admin" && platformIds.has(m.org_id));
  }, [me, orgs]);

  const {
    data: kmaasStatus,
    isFetching: kmaasFetching,
    isError: kmaasError,
    refetch: refetchKmaas,
  } = useQuery({
    ...consoleKmaasConfigStatusQuery,
    enabled: isPlatformAdmin,
  });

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

      <section className="space-y-3 rounded-lg border bg-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-muted-foreground" />
            <h2 className="font-medium">{t("wizSettingsTitle")}</h2>
          </div>
          <span className="text-xs text-muted-foreground">
            {briefing?.state.onboardingCompletedAt
              ? t("wizOnboardingStatusDone")
              : t("wizOnboardingStatusPending")}
          </span>
        </div>
        <p className="text-sm text-muted-foreground">{t("wizSettingsDesc")}</p>
        <div className="flex flex-wrap gap-2 pt-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => openOnboarding(0)}
            className="whitespace-nowrap shrink-0"
          >
            <Compass className="h-4 w-4" />
            {t("wizRelaunchOnboarding")}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={openBriefing}
            className="whitespace-nowrap shrink-0"
          >
            <ShieldAlert className="h-4 w-4" />
            {t("wizOpenBriefing")}
            {briefing && briefing.activeItems.length > 0 && (
              <span className="ml-1 font-mono tabular-nums">({briefing.activeItems.length})</span>
            )}
          </Button>
          {briefing && briefing.summary.snoozedCount > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={async () => {
                try {
                  await consoleMutations.updateWizardState({ clearSnoozes: true });
                  await qc.invalidateQueries({ queryKey: ["console", "wizard-briefing"] });
                  toast.success(t("wizSnoozedCleared"));
                } catch (x) {
                  toast.error(x instanceof Error ? x.message : String(x));
                }
              }}
              className="whitespace-nowrap shrink-0"
            >
              {t("wizRestoreSnoozed")} ({briefing.summary.snoozedCount})
            </Button>
          )}
        </div>
      </section>

      {isPlatformAdmin && (
        <section className="space-y-4 rounded-lg border bg-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Server className="h-4 w-4 text-muted-foreground" />
              <h2 className="font-medium">{t("kmaasBackendTitle")}</h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {kmaasStatus?.mode === "demo" ? (
                <Badge variant="outline">{t("demo")}</Badge>
              ) : kmaasStatus?.configured ? (
                <Badge variant="default">{t("kmaasConfigured")}</Badge>
              ) : (
                <Badge variant="destructive">{t("kmaasNotConfigured")}</Badge>
              )}
              <Button
                variant="outline"
                size="sm"
                disabled={kmaasFetching}
                onClick={() => refetchKmaas()}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${kmaasFetching ? "animate-spin" : ""}`} />
                {t("kmaasRefreshStatus")}
              </Button>
            </div>
          </div>

          <p className="text-sm text-muted-foreground">{t("kmaasBackendDesc")}</p>

          {kmaasStatus?.mode === "demo" && (
            <div className="rounded border border-accent bg-accent/10 px-3 py-2 text-xs text-muted-foreground">
              {t("kmaasDemoNotice")}
            </div>
          )}

          {kmaasError && (
            <div className="rounded border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {t("kmaasStatusUnavailable")}
            </div>
          )}

          {kmaasStatus && (
            <div className="space-y-3">
              {kmaasStatus.apiBaseUrl && (
                <div className="space-y-1">
                  <div className="text-xs font-medium text-muted-foreground">
                    {t("kmaasBaseUrl")}
                  </div>
                  <div className="break-all rounded-md border bg-muted/40 px-3 py-2 font-mono text-xs">
                    {kmaasStatus.apiBaseUrl}
                  </div>
                </div>
              )}

              <div className="divide-y rounded-md border">
                <EnvCheckRow
                  name={t("kmaasEnvUrl")}
                  ok={kmaasStatus.apiUrlConfigured}
                  okLabel={t("kmaasStatusSet")}
                  missingLabel={t("kmaasStatusMissing")}
                />
                <EnvCheckRow
                  name={t("kmaasEnvKeyName")}
                  ok={kmaasStatus.apiKeyNameConfigured}
                  okLabel={t("kmaasStatusSet")}
                  missingLabel={t("kmaasStatusMissing")}
                />
                <EnvCheckRow
                  name={t("kmaasEnvKeyValue")}
                  ok={kmaasStatus.apiKeyValueConfigured}
                  okLabel={t("kmaasStatusSet")}
                  missingLabel={t("kmaasStatusMissing")}
                />
                <div className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                  <span className="font-mono">{t("kmaasEnvKeyVersionPrefix")}</span>
                  <Badge variant="outline">
                    {kmaasStatus.keyVersionNoPrefix ? t("kmaasPrefixOn") : t("kmaasPrefixOff")}
                  </Badge>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>{t("kmaasAuthSchemeBasic")}</span>
                <span>{t("kmaasSecretsServerOnly")}</span>
              </div>
            </div>
          )}
        </section>
      )}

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

function EnvCheckRow({
  name,
  ok,
  okLabel,
  missingLabel,
}: {
  name: string;
  ok: boolean;
  okLabel: string;
  missingLabel: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
      <span className="font-mono">{name}</span>
      <span
        className={`inline-flex items-center gap-1.5 font-medium ${ok ? "text-primary" : "text-destructive"}`}
      >
        {ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
        {ok ? okLabel : missingLabel}
      </span>
    </div>
  );
}
