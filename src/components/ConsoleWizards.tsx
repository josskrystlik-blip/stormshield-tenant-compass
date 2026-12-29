import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  consoleMeQuery,
  consoleMutations,
  consoleOrgsQuery,
  consoleWizardBriefingQuery,
} from "@/lib/console-api";
import { useAuthMode } from "@/lib/auth-mode";
import type { WizardBriefingResult } from "@/lib/wizard-rules";
import { OnboardingWizard } from "./OnboardingWizard";
import { SignInDecisionWizard } from "./SignInDecisionWizard";

interface WizardController {
  briefing: WizardBriefingResult | null;
  openOnboarding: (step?: number) => void;
  openBriefing: () => void;
}

const WizardContext = createContext<WizardController>({
  briefing: null,
  openOnboarding: () => {},
  openBriefing: () => {},
});

export function useConsoleWizards() {
  return useContext(WizardContext);
}

export function ConsoleWizardProvider({ children }: { children: ReactNode }) {
  const { mode, user } = useAuthMode();
  const qc = useQueryClient();
  const enabled = mode === "firebase" || mode === "demo";

  const { data: me } = useQuery({ ...consoleMeQuery, enabled });
  const { data: orgs = [] } = useQuery({ ...consoleOrgsQuery, enabled });
  const { data: briefing = null, isFetched } = useQuery({
    ...consoleWizardBriefingQuery,
    enabled,
  });

  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [onboardingStepOverride, setOnboardingStepOverride] = useState<number | null>(null);
  const [briefingOpen, setBriefingOpen] = useState(false);
  const autoShownForSessionRef = useRef<string | null>(null);

  const sessionKey = enabled ? `${mode}:${me?.user.uid ?? user?.uid ?? ""}` : null;

  useEffect(() => {
    if (!enabled || !sessionKey || !isFetched || !briefing) return;
    if (autoShownForSessionRef.current === sessionKey) return;
    autoShownForSessionRef.current = sessionKey;

    if (!briefing.state.onboardingCompletedAt) {
      setOnboardingOpen(true);
      return;
    }

    if (briefing.activeItems.length > 0) {
      setBriefingOpen(true);
      void consoleMutations
        .updateWizardState({ markBriefingSeen: true })
        .then(() => qc.invalidateQueries({ queryKey: ["console", "wizard-briefing"] }))
        .catch(() => {});
    }
  }, [enabled, sessionKey, isFetched, briefing, qc]);

  useEffect(() => {
    if (!enabled) {
      autoShownForSessionRef.current = null;
      setOnboardingOpen(false);
      setBriefingOpen(false);
    }
  }, [enabled]);

  const isPlatformAdmin = useMemo(() => {
    if (!me) return false;
    const platformIds = new Set(orgs.filter((o) => o.kind === "platform").map((o) => o.id));
    return me.memberships.some((m) => m.role === "admin" && platformIds.has(m.org_id));
  }, [me, orgs]);

  const controller = useMemo<WizardController>(
    () => ({
      briefing,
      openOnboarding: (step) => {
        setOnboardingStepOverride(step ?? null);
        setOnboardingOpen(true);
      },
      openBriefing: () => {
        setBriefingOpen(true);
      },
    }),
    [briefing],
  );

  return (
    <WizardContext.Provider value={controller}>
      {children}
      <OnboardingWizard
        open={onboardingOpen}
        initialStep={onboardingStepOverride ?? briefing?.state.onboardingStep ?? 0}
        orgs={orgs}
        pendingDecisionsCount={briefing?.activeItems.length ?? 0}
        isPlatformAdmin={isPlatformAdmin}
        onOpenChange={(next) => {
          setOnboardingOpen(next);
          if (!next) setOnboardingStepOverride(null);
        }}
        onOpenBriefing={() => setBriefingOpen(true)}
      />
      <SignInDecisionWizard
        open={briefingOpen}
        briefing={briefing}
        onOpenChange={setBriefingOpen}
      />
    </WizardContext.Provider>
  );
}
