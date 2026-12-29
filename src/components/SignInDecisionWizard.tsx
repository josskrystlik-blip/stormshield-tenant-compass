import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { consoleMutations } from "@/lib/console-api";
import type {
  WizardAlertCategory,
  WizardAlertSeverity,
  WizardBriefingResult,
  WizardDecisionItem,
} from "@/lib/wizard-rules";
import { useT } from "@/lib/i18n";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  KeyRound,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";

interface SignInDecisionWizardProps {
  open: boolean;
  briefing: WizardBriefingResult | null;
  onOpenChange: (open: boolean) => void;
}

export function SignInDecisionWizard({ open, briefing, onOpenChange }: SignInDecisionWizardProps) {
  const { t } = useT();
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [quotaInput, setQuotaInput] = useState("");
  const [healthPayload, setHealthPayload] = useState<Record<string, unknown> | null>(null);

  const items = useMemo(() => briefing?.activeItems ?? [], [briefing]);

  useEffect(() => {
    if (!open) return;
    if (items.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !items.some((i) => i.id === selectedId)) {
      setSelectedId(items[0]!.id);
    }
  }, [open, items, selectedId]);

  const currentIdx = Math.max(
    0,
    items.findIndex((i) => i.id === selectedId),
  );
  const currentItem: WizardDecisionItem | null = items[currentIdx] ?? items[0] ?? null;

  useEffect(() => {
    setHealthPayload(null);
    if (!currentItem || currentItem.category !== "quota") {
      setQuotaInput("");
      return;
    }
    const used = currentItem.meta.usedOps ?? 0;
    const limit = currentItem.meta.limitOps ?? 0;
    const suggested = Math.max(1000, Math.ceil((Math.max(used, limit) * 1.25) / 1000) * 1000);
    setQuotaInput(String(suggested));
  }, [currentItem]);

  async function refreshAll() {
    await qc.invalidateQueries({ queryKey: ["console"] });
  }

  async function runAction(fn: () => Promise<unknown>, successMessage?: string) {
    setBusy(true);
    try {
      await fn();
      await refreshAll();
      if (successMessage) toast.success(successMessage);
    } catch (x) {
      toast.error(x instanceof Error ? x.message : String(x));
    } finally {
      setBusy(false);
    }
  }

  function formatImpact(item: WizardDecisionItem): string {
    switch (item.category) {
      case "expiry":
        return item.meta.phase === "expired"
          ? t("wizImpactExpiryExpired")
          : t("wizImpactExpirySoon").replace("{days}", String(item.meta.daysLeft ?? 0));
      case "quota":
        return (
          item.meta.quotaLevel === "exceeded"
            ? t("wizImpactQuotaExceeded")
            : t("wizImpactQuotaWarning")
        )
          .replace("{percent}", String(item.meta.percent ?? 0))
          .replace("{used}", (item.meta.usedOps ?? 0).toLocaleString())
          .replace("{limit}", (item.meta.limitOps ?? 0).toLocaleString());
      case "siem":
        return t("wizImpactSiemError")
          .replace("{name}", item.meta.siemName ?? "SIEM")
          .replace("{status}", item.meta.lastStatus ?? "error");
      case "key_rotation":
        return t("wizImpactKeyRotation")
          .replace("{name}", item.meta.keyName ?? "")
          .replace("{module}", item.meta.module ?? "")
          .replace("{alg}", item.meta.algorithm ?? "");
      case "logs_silence":
        return t("wizImpactLogsSilence").replace(
          "{date}",
          item.meta.lastLogAt ? new Date(item.meta.lastLogAt).toLocaleString() : t("never"),
        );
      case "kmaas_config":
        return item.meta.reason === "server_unconfigured"
          ? t("wizImpactKmaasServer")
          : t("wizImpactKmaasMissingTenant");
    }
  }

  function categoryLabel(cat: WizardAlertCategory): string {
    switch (cat) {
      case "expiry":
        return t("wizCatExpiry");
      case "quota":
        return t("wizCatQuota");
      case "siem":
        return t("wizCatSiem");
      case "key_rotation":
        return t("wizCatKeyRotation");
      case "logs_silence":
        return t("wizCatLogsSilence");
      case "kmaas_config":
        return t("wizCatKmaasConfig");
    }
  }

  function SeverityIndicator({ severity }: { severity: WizardAlertSeverity }) {
    if (severity === "critical") {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-destructive">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          {t("wizSeverityCritical")}
        </span>
      );
    }
    if (severity === "warning") {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-warning">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          {t("wizSeverityWarning")}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-primary">
        <Info className="h-3.5 w-3.5 shrink-0" />
        {t("wizSeverityInfo")}
      </span>
    );
  }

  const summary = briefing?.summary;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader className="space-y-1.5">
          <div className="flex items-center gap-2 text-primary">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span className="text-xs font-medium text-muted-foreground">
              {t("wizBriefingSubtitle").replace("{count}", String(items.length))}
            </span>
          </div>
          <DialogTitle className="text-xl">{t("wizBriefingTitle")}</DialogTitle>
          <DialogDescription className="sr-only">
            {t("wizBriefingSubtitle").replace("{count}", String(items.length))}
          </DialogDescription>
        </DialogHeader>

        {summary && items.length > 0 && (
          <div className="grid grid-cols-3 divide-x rounded-md border bg-muted/20">
            <div className="p-3">
              <div className="text-xs text-muted-foreground">{t("wizStatPending")}</div>
              <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums">
                {summary.activeCount}
              </div>
            </div>
            <div className="p-3">
              <div className="text-xs text-muted-foreground">{t("wizStatCustomers")}</div>
              <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums">
                {summary.impactedCustomersCount}
              </div>
            </div>
            <div className="p-3">
              <div className="text-xs text-muted-foreground">{t("wizStatPartners")}</div>
              <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums">
                {summary.impactedPartnersCount}
              </div>
            </div>
          </div>
        )}

        {items.length === 0 || !currentItem ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-md border bg-muted/20 px-6 py-10 text-center">
            <CheckCircle2 className="h-8 w-8 text-primary" />
            <h3 className="text-base font-semibold">{t("wizAllResolvedTitle")}</h3>
            <p className="max-w-md text-sm text-muted-foreground">{t("wizAllResolvedBody")}</p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-[15rem_minmax(0,1fr)]">
            <div
              className="flex max-h-60 flex-col divide-y overflow-y-auto rounded-md border md:max-h-96"
              role="listbox"
              aria-label={t("wizBriefingTitle")}
            >
              {items.map((item) => {
                const active = item.id === currentItem.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => setSelectedId(item.id)}
                    className={`flex flex-col gap-1 px-3 py-2.5 text-left transition-colors ${
                      active ? "bg-muted" : "hover:bg-muted/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <SeverityIndicator severity={item.severity} />
                      <span className="truncate text-[11px] text-muted-foreground">
                        {categoryLabel(item.category)}
                      </span>
                    </div>
                    <div className="truncate text-sm font-medium">{item.orgName}</div>
                    {item.partnerName && (
                      <div className="truncate text-xs text-muted-foreground">
                        {item.partnerName}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col justify-between space-y-5 rounded-md border p-4">
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b pb-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <SeverityIndicator severity={currentItem.severity} />
                      <span aria-hidden="true">·</span>
                      <span>{categoryLabel(currentItem.category)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {t("wizItemCounter")
                          .replace("{current}", String(currentIdx + 1))
                          .replace("{total}", String(items.length))}
                      </span>
                    </div>
                    <h3 className="text-lg font-semibold leading-snug">{currentItem.orgName}</h3>
                    {currentItem.partnerName && (
                      <div className="text-xs text-muted-foreground">
                        {t("partner")} : {currentItem.partnerName}
                      </div>
                    )}
                  </div>
                  <Link
                    to="/orgs/$orgId"
                    params={{ orgId: currentItem.orgId }}
                    onClick={() => onOpenChange(false)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline whitespace-nowrap shrink-0"
                  >
                    {t("wizOpenOrg")}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-muted-foreground">
                    {t("wizImpactLabel")}
                  </div>
                  <p className="text-sm leading-relaxed">{formatImpact(currentItem)}</p>
                </div>

                <div className="space-y-2.5 border-t pt-4">
                  <div className="text-xs font-medium text-muted-foreground">
                    {t("wizActionLabel")}
                  </div>

                  {currentItem.category === "expiry" && (
                    <div className="flex flex-wrap gap-2">
                      {currentItem.isAdmin ? (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() =>
                              runAction(
                                () =>
                                  consoleMutations.manageTestTenant(currentItem.orgId, "extend"),
                                t("extended"),
                              )
                            }
                            className="whitespace-nowrap shrink-0"
                          >
                            {t("wizExtend30")}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            disabled={busy}
                            onClick={() =>
                              runAction(
                                () =>
                                  consoleMutations.manageTestTenant(currentItem.orgId, "convert"),
                                t("converted"),
                              )
                            }
                            className="whitespace-nowrap shrink-0"
                          >
                            {t("wizConvertProd")}
                          </Button>
                        </>
                      ) : (
                        <p className="text-xs text-muted-foreground">{t("wizReadOnlyNote")}</p>
                      )}
                    </div>
                  )}

                  {currentItem.category === "quota" &&
                    (currentItem.isAdmin ? (
                      <form
                        className="space-y-3"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const val = Number(quotaInput);
                          if (!Number.isFinite(val) || val <= 0) return;
                          runAction(
                            () => consoleMutations.updateQuota(currentItem.orgId, Math.floor(val)),
                            t("quotaSaved"),
                          );
                        }}
                      >
                        <div className="space-y-1.5">
                          <Label htmlFor="wizard-quota-input" className="text-xs">
                            {t("wizNewQuotaLabel")}
                          </Label>
                          <div className="flex flex-wrap gap-2">
                            <Input
                              id="wizard-quota-input"
                              type="number"
                              min={1}
                              max={1_000_000_000}
                              value={quotaInput}
                              onChange={(e) => setQuotaInput(e.target.value)}
                              className="w-44 font-mono tabular-nums"
                            />
                            <Button
                              type="submit"
                              size="sm"
                              disabled={busy}
                              className="whitespace-nowrap shrink-0"
                            >
                              {t("wizApplyQuota")}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() =>
                                runAction(
                                  () => consoleMutations.updateQuota(currentItem.orgId, null),
                                  t("quotaSaved"),
                                )
                              }
                              className="whitespace-nowrap shrink-0"
                            >
                              {t("wizRemoveQuota")}
                            </Button>
                          </div>
                        </div>
                      </form>
                    ) : (
                      <p className="text-xs text-muted-foreground">{t("wizReadOnlyNote")}</p>
                    ))}

                  {currentItem.category === "key_rotation" && (
                    <div className="flex flex-wrap gap-2">
                      {currentItem.canManage && currentItem.meta.keyId ? (
                        <Button
                          type="button"
                          size="sm"
                          disabled={busy}
                          onClick={() =>
                            runAction(
                              () =>
                                consoleMutations.updateKey(
                                  currentItem.orgId,
                                  currentItem.meta.keyId!,
                                  "rotate",
                                ),
                              t("wizActionDoneToast"),
                            )
                          }
                          className="whitespace-nowrap shrink-0"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          {t("wizRotateKeyNow")}
                        </Button>
                      ) : (
                        <p className="text-xs text-muted-foreground">{t("wizReadOnlyNote")}</p>
                      )}
                    </div>
                  )}

                  {currentItem.category === "siem" && (
                    <div className="flex flex-wrap gap-2">
                      {currentItem.canManage && currentItem.meta.siemId ? (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            disabled={busy}
                            onClick={() =>
                              runAction(async () => {
                                const res = await consoleMutations.testSiem(
                                  currentItem.orgId,
                                  currentItem.meta.siemId!,
                                );
                                toast.info(t("wizSiemTestResult").replace("{status}", res.status));
                              })
                            }
                            className="whitespace-nowrap shrink-0"
                          >
                            <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
                            {t("wizRetestSiem")}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() =>
                              runAction(
                                () =>
                                  consoleMutations.updateSiem(
                                    currentItem.orgId,
                                    currentItem.meta.siemId!,
                                    { enabled: false },
                                  ),
                                t("siemUpdated"),
                              )
                            }
                            className="whitespace-nowrap shrink-0"
                          >
                            {t("wizDisableSiem")}
                          </Button>
                        </>
                      ) : (
                        <p className="text-xs text-muted-foreground">{t("wizReadOnlyNote")}</p>
                      )}
                    </div>
                  )}

                  {currentItem.category === "logs_silence" && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              const res = await consoleMutations.kmaasHealth(currentItem.orgId);
                              setHealthPayload(res.payload);
                            } catch (x) {
                              toast.error(x instanceof Error ? x.message : String(x));
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="whitespace-nowrap shrink-0"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
                          {t("wizCheckKmaasHealth")}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          asChild
                          className="whitespace-nowrap shrink-0"
                        >
                          <Link
                            to="/orgs/$orgId"
                            params={{ orgId: currentItem.orgId }}
                            onClick={() => onOpenChange(false)}
                          >
                            {t("wizOpenOrg")}
                          </Link>
                        </Button>
                      </div>
                      {healthPayload && (
                        <pre className="max-h-28 overflow-auto rounded border bg-muted p-2 font-mono text-xs">
                          {JSON.stringify(healthPayload, null, 2)}
                        </pre>
                      )}
                    </div>
                  )}

                  {currentItem.category === "kmaas_config" && (
                    <div className="flex flex-wrap gap-2">
                      {currentItem.meta.reason === "server_unconfigured" ? (
                        <Button
                          type="button"
                          size="sm"
                          asChild
                          className="whitespace-nowrap shrink-0"
                        >
                          <Link to="/settings" onClick={() => onOpenChange(false)}>
                            {t("wizOpenSettings")}
                          </Link>
                        </Button>
                      ) : currentItem.isAdmin ? (
                        <Button
                          type="button"
                          size="sm"
                          disabled={busy}
                          onClick={() =>
                            runAction(
                              () => consoleMutations.updateApiMode(currentItem.orgId, "mock"),
                              t("apiModeUpdated"),
                            )
                          }
                          className="whitespace-nowrap shrink-0"
                        >
                          {t("wizSwitchToMock")}
                        </Button>
                      ) : (
                        <p className="text-xs text-muted-foreground">{t("wizReadOnlyNote")}</p>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () =>
                        consoleMutations.updateWizardState({
                          snoozeAlertId: currentItem.id,
                          snoozeHours: 24,
                        }),
                      t("wizSnoozedToast"),
                    )
                  }
                  className="text-muted-foreground whitespace-nowrap shrink-0"
                >
                  <Clock className="h-3.5 w-3.5" />
                  {t("wizSnooze24h")}
                </Button>

                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={currentIdx <= 0}
                    onClick={() => {
                      const prev = items[currentIdx - 1];
                      if (prev) setSelectedId(prev.id);
                    }}
                    className="whitespace-nowrap shrink-0"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    {t("wizBack")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={currentIdx >= items.length - 1}
                    onClick={() => {
                      const next = items[currentIdx + 1];
                      if (next) setSelectedId(next.id);
                    }}
                    className="whitespace-nowrap shrink-0"
                  >
                    {t("wizNext")}
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}

        <DialogFooter className="border-t pt-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="whitespace-nowrap shrink-0"
          >
            {t("wizClose")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
