import { Badge } from "@/components/ui/badge";
import { useT } from "@/lib/i18n";
import { quotaState, type QuotaLevel } from "@/lib/quota-rules";
import { AlertTriangle, CheckCircle2, OctagonAlert } from "lucide-react";

export function QuotaBadge({ level, percent }: { level: QuotaLevel; percent?: number | null }) {
  const { t } = useT();
  if (level === "none") {
    return <span className="text-xs text-muted-foreground">{t("unlimited")}</span>;
  }
  if (level === "exceeded") {
    return (
      <Badge variant="destructive" className="gap-1 whitespace-nowrap">
        <OctagonAlert className="h-3 w-3" />
        {t("quotaExceeded")}
        {percent != null ? ` (${percent}%)` : ""}
      </Badge>
    );
  }
  if (level === "warning") {
    return (
      <Badge
        variant="outline"
        className="gap-1 whitespace-nowrap border-warning text-foreground bg-warning/20"
      >
        <AlertTriangle className="h-3 w-3 text-warning" />
        {t("quotaWarning")}
        {percent != null ? ` (${percent}%)` : ""}
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" className="gap-1 whitespace-nowrap">
      <CheckCircle2 className="h-3 w-3 text-success" />
      {percent != null ? `${percent}%` : t("quotaOk")}
    </Badge>
  );
}

export function QuotaBar({
  used,
  limit,
  compact = false,
}: {
  used: number;
  limit: number | null | undefined;
  compact?: boolean;
}) {
  const { t } = useT();
  const state = quotaState(used, limit);
  const widthPct = state.ratio != null ? Math.min(100, Math.round(state.ratio * 100)) : 0;
  const fillClass =
    state.level === "exceeded"
      ? "bg-destructive"
      : state.level === "warning"
        ? "bg-warning"
        : "bg-primary";

  if (state.limit == null) {
    return (
      <div className="text-xs text-muted-foreground">
        <span className="font-mono">{state.used.toLocaleString()}</span> · {t("unlimited")}
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-mono">
          {state.used.toLocaleString()} / {state.limit.toLocaleString()}
        </span>
        {!compact && <QuotaBadge level={state.level} percent={state.percent} />}
      </div>
      <div
        role="progressbar"
        aria-valuenow={state.percent ?? 0}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        <div
          className={`h-full rounded-full transition-all ${fillClass}`}
          style={{ width: `${widthPct}%` }}
        />
      </div>
    </div>
  );
}
