import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { consoleMutations } from "@/lib/console-api";
import type { ConsoleOrg } from "@/lib/console-types";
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
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  KeyRound,
  ShieldCheck,
} from "lucide-react";

interface OnboardingWizardProps {
  open: boolean;
  initialStep: number;
  orgs: ConsoleOrg[];
  pendingDecisionsCount: number;
  isPlatformAdmin: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenBriefing: () => void;
}

export function OnboardingWizard({
  open,
  initialStep,
  orgs,
  pendingDecisionsCount,
  isPlatformAdmin,
  onOpenChange,
  onOpenBriefing,
}: OnboardingWizardProps) {
  const { t } = useT();
  const qc = useQueryClient();
  const [step, setStep] = useState(initialStep);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setStep(Math.max(0, Math.min(2, initialStep)));
    }
  }, [open, initialStep]);

  const partnerCount = orgs.filter((o) => o.kind === "partner" && !o.is_demo).length;
  const customerCount = orgs.filter(
    (o) => o.kind === "customer" && !o.is_test && !o.is_demo,
  ).length;
  const testCount = orgs.filter((o) => o.kind === "customer" && o.is_test).length;

  async function goToStep(nextStep: number) {
    const clamped = Math.max(0, Math.min(2, nextStep));
    setStep(clamped);
    try {
      await consoleMutations.updateWizardState({ onboardingStep: clamped });
      qc.invalidateQueries({ queryKey: ["console", "wizard-briefing"] });
    } catch {
      // Non-blocking step bookmark update
    }
  }

  async function finish(reviewBriefing: boolean) {
    setSaving(true);
    try {
      await consoleMutations.updateWizardState({ completeOnboarding: true });
      await qc.invalidateQueries({ queryKey: ["console", "wizard-briefing"] });
      onOpenChange(false);
      if (reviewBriefing && pendingDecisionsCount > 0) {
        onOpenBriefing();
      }
    } catch (x) {
      toast.error(x instanceof Error ? x.message : String(x));
    } finally {
      setSaving(false);
    }
  }

  const navSteps = [
    { idx: 0, label: t("wizOnboardStep1Nav") },
    { idx: 1, label: t("wizOnboardStep2Nav") },
    { idx: 2, label: t("wizOnboardStep3Nav") },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <div className="flex items-center gap-2 text-primary">
              <Compass className="h-4 w-4 shrink-0" />
              <span className="text-xs font-medium text-muted-foreground">
                {t("wizOnboardSubtitle")
                  .replace("{step}", String(step + 1))
                  .replace("{total}", "3")}
              </span>
            </div>
          </div>
          <DialogTitle className="text-xl">{t("wizOnboardTitle")}</DialogTitle>
          <DialogDescription className="sr-only">{t("wizOnboardStep1Body")}</DialogDescription>
        </DialogHeader>

        <div
          className="grid grid-cols-3 gap-1 rounded-md border bg-muted/50 p-1"
          role="tablist"
          aria-label={t("wizOnboardTitle")}
        >
          {navSteps.map((s) => (
            <button
              key={s.idx}
              type="button"
              role="tab"
              aria-selected={step === s.idx}
              onClick={() => goToStep(s.idx)}
              className={`min-h-9 truncate rounded px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                step === s.idx
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="space-y-5 py-1">
          {step === 0 && (
            <div className="space-y-4">
              <div>
                <h3 className="text-base font-semibold">{t("wizOnboardStep1Title")}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  {t("wizOnboardStep1Body")}
                </p>
              </div>

              <div className="grid grid-cols-3 divide-x rounded-md border bg-muted/20">
                <div className="p-3.5">
                  <div className="text-xs text-muted-foreground">{t("partners")}</div>
                  <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
                    {partnerCount}
                  </div>
                </div>
                <div className="p-3.5">
                  <div className="text-xs text-muted-foreground">{t("customers")}</div>
                  <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
                    {customerCount}
                  </div>
                </div>
                <div className="p-3.5">
                  <div className="text-xs text-muted-foreground">{t("test")}</div>
                  <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
                    {testCount}
                  </div>
                </div>
              </div>

              <div className="divide-y rounded-md border">
                <div className="flex items-start gap-3 p-3.5">
                  <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{t("wizOnboardHierarchyPlatform")}</div>
                    <p className="text-xs text-muted-foreground">
                      {t("wizOnboardHierarchyPlatformNote")}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3 p-3.5">
                  <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{t("wizOnboardHierarchyPartner")}</div>
                    <p className="text-xs text-muted-foreground">
                      {t("wizOnboardHierarchyPartnerNote")}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3 p-3.5">
                  <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{t("wizOnboardHierarchyCustomer")}</div>
                    <p className="text-xs text-muted-foreground">
                      {t("wizOnboardHierarchyCustomerNote")}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div>
                <h3 className="text-base font-semibold">{t("wizOnboardStep2Title")}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  {t("wizOnboardStep2Body")}
                </p>
              </div>

              <ul className="divide-y rounded-md border">
                <li className="flex items-start gap-3 p-3.5 text-sm">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span>{t("wizOnboardKmaasFact1")}</span>
                </li>
                <li className="flex items-start gap-3 p-3.5 text-sm">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span>{t("wizOnboardKmaasFact2")}</span>
                </li>
                <li className="flex items-start gap-3 p-3.5 text-sm">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span>{t("wizOnboardKmaasFact3")}</span>
                </li>
              </ul>

              {isPlatformAdmin && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-muted/30 px-4 py-3 text-xs">
                  <span className="text-muted-foreground">{t("kmaasSecretsServerOnly")}</span>
                  <Link
                    to="/settings"
                    onClick={() => onOpenChange(false)}
                    className="inline-flex items-center gap-1 font-medium text-primary hover:underline whitespace-nowrap shrink-0"
                  >
                    {t("wizOpenSettings")}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div>
                <h3 className="text-base font-semibold">{t("wizOnboardStep3Title")}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  {t("wizOnboardStep3Body")}
                </p>
              </div>

              <ul className="divide-y rounded-md border">
                <li className="flex items-start gap-3 p-3.5 text-sm">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span>{t("wizOnboardCover1")}</span>
                </li>
                <li className="flex items-start gap-3 p-3.5 text-sm">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span>{t("wizOnboardCover2")}</span>
                </li>
                <li className="flex items-start gap-3 p-3.5 text-sm">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span>{t("wizOnboardCover3")}</span>
                </li>
                <li className="flex items-start gap-3 p-3.5 text-sm">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span>{t("wizOnboardCover4")}</span>
                </li>
              </ul>
            </div>
          )}
        </div>

        <DialogFooter className="flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            {step > 0 ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => goToStep(step - 1)}
                className="whitespace-nowrap shrink-0"
              >
                <ChevronLeft className="h-4 w-4" />
                {t("wizBack")}
              </Button>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onOpenChange(false)}
                className="whitespace-nowrap shrink-0"
              >
                {t("wizSkipForNow")}
              </Button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {step < 2 ? (
              <Button
                type="button"
                size="sm"
                onClick={() => goToStep(step + 1)}
                className="whitespace-nowrap shrink-0"
              >
                {t("wizNext")}
                <ChevronRight className="h-4 w-4" />
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  variant={pendingDecisionsCount > 0 ? "outline" : "default"}
                  size="sm"
                  disabled={saving}
                  onClick={() => finish(false)}
                  className="whitespace-nowrap shrink-0"
                >
                  {t("wizFinish")}
                </Button>
                {pendingDecisionsCount > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={saving}
                    onClick={() => finish(true)}
                    className="whitespace-nowrap shrink-0"
                  >
                    {t("wizFinishAndReview").replace("{n}", String(pendingDecisionsCount))}
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                )}
              </>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
