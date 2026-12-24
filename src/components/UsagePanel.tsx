import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { consoleUsageQuery } from "@/lib/console-api";
import { useT } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { summarizeUsage, usageToCsv } from "@/lib/log-statistics";

export function UsagePanel({ orgIds, compact = false }: { orgIds: string[]; compact?: boolean }) {
  const { t } = useT();
  const [day, setDay] = useState(new Date().toISOString().slice(0, 10));
  const [history, setHistory] = useState(compact);
  const {
    data = [],
    error,
    isPending,
  } = useQuery({
    ...consoleUsageQuery(orgIds, history ? undefined : day),
    enabled: orgIds.length > 0,
  });
  const summary = useMemo(() => summarizeUsage(data), [data]);
  const daily = useMemo(() => {
    const days = new Map<string, number>();
    for (let i = 29; i >= 0; i--)
      days.set(new Date(Date.now() - i * 86400000).toISOString().slice(0, 10), 0);
    for (const row of data)
      if (row.metric === "operations") {
        const date = row.bucket.slice(0, 10);
        days.set(date, (days.get(date) ?? 0) + Number(row.count));
      }
    return [...days].map(([date, operations]) => ({ hour: date.slice(5), operations }));
  }, [data]);

  function exportCsv() {
    const csv = usageToCsv(data);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `statistics-${history ? "30-days" : day}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div className="space-y-6">
      {!compact && (
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex gap-1" role="group" aria-label={t("period")}>
            <Button variant={history ? "outline" : "default"} onClick={() => setHistory(false)}>
              {t("oneDay")}
            </Button>
            <Button variant={history ? "default" : "outline"} onClick={() => setHistory(true)}>
              {t("last30")}
            </Button>
          </div>
          {!history && (
            <div className="space-y-1">
              <Label htmlFor="usage-day">{t("date")} · UTC</Label>
              <Input
                id="usage-day"
                type="date"
                className="w-44"
                value={day}
                max={new Date().toISOString().slice(0, 10)}
                onChange={(e) => {
                  if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) setDay(e.target.value);
                }}
              />
            </div>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {t("statsUnavailable")}
        </p>
      )}
      {isPending && orgIds.length > 0 && (
        <p className="text-muted-foreground">{t("statsLoading")}</p>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label={t("receivedLogs")}
          value={summary.logs.toLocaleString()}
          sub={history ? t("last30") : `${day} · UTC`}
        />
        <Stat
          label={t("totalOps")}
          value={summary.operations.toLocaleString()}
          sub={history ? t("last30") : `${day} · UTC`}
        />
        <Stat
          label={t("failures")}
          value={summary.failures.toLocaleString()}
          sub={
            summary.operations
              ? `${((summary.failures / summary.operations) * 100).toFixed(1)} %`
              : "—"
          }
        />
        <Stat
          label={t("successes")}
          value={(summary.operations - summary.failures - summary.unknown).toLocaleString()}
          sub={`${t("unknownResults")}: ${summary.unknown}`}
        />
      </div>
      {summary.legacy > 0 && (
        <p className="text-sm text-muted-foreground">
          {t("legacyStats")}: {summary.legacy.toLocaleString()}
        </p>
      )}
      <div>
        <div className="mb-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <h3 className="min-w-0 text-sm font-medium">
            {history ? t("operations") : t("hourlyActivity")} ·{" "}
            {history ? t("last30") : `${day} · UTC`}
          </h3>
          {!compact && (
            <Button
              size="icon"
              variant="outline"
              onClick={exportCsv}
              aria-label={t("exportCsv")}
              title={t("exportCsv")}
            >
              <Download className="h-4 w-4" />
            </Button>
          )}
        </div>
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={history ? daily : summary.hours}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="hour" fontSize={11} stroke="var(--muted-foreground)" />
              <YAxis fontSize={11} stroke="var(--muted-foreground)" width={40} />
              <Tooltip />
              {!history && (
                <Bar
                  dataKey="logs"
                  name={t("receivedLogs")}
                  fill="var(--chart-2)"
                  radius={[2, 2, 0, 0]}
                />
              )}
              <Bar
                dataKey="operations"
                name={t("operations")}
                fill="var(--chart-1)"
                radius={[2, 2, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
      {!compact && (
        <div className="grid gap-6 sm:grid-cols-2">
          {[
            { title: t("byOperation"), rows: summary.byOperation },
            { title: t("byModule"), rows: summary.byModule },
          ].map((group) => (
            <section key={group.title}>
              <h3 className="mb-3 text-sm font-medium">{group.title}</h3>
              {!group.rows.length && <p className="text-sm text-muted-foreground">{t("noData")}</p>}
              <div className="divide-y divide-border">
                {group.rows.map(([name, count]) => (
                  <div key={name} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className="break-all font-mono">{name}</span>
                    <span className="font-mono">{count.toLocaleString()}</span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="min-w-0 rounded-lg border bg-card p-3 sm:p-4">
      <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-1 break-all font-mono text-2xl font-semibold">{value}</div>
      <div className="text-xs text-muted-foreground">{sub}</div>
    </div>
  );
}
