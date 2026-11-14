import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { usageQuery } from "@/lib/queries";
import { useT } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";

export function UsagePanel({ orgIds, compact = false }: { orgIds: string[]; compact?: boolean }) {
  const { t } = useT();
  const { data = [] } = useQuery({ ...usageQuery(orgIds), enabled: orgIds.length > 0 });
  const { daily, byOp, failures } = useMemo(() => {
    const d = new Map<string, number>();
    const o = new Map<string, number>();
    let f = 0;
    for (let i = 29; i >= 0; i--)
      d.set(new Date(Date.now() - i * 86400000).toISOString().slice(5, 10), 0);
    for (const e of data) {
      const k = e.occurred_at.slice(5, 10);
      d.set(k, (d.get(k) ?? 0) + 1);
      o.set(e.operation, (o.get(e.operation) ?? 0) + 1);
      if (e.outcome === "failure") f++;
    }
    return {
      daily: [...d].map(([day, n]) => ({ day, n })),
      byOp: [...o].sort((a, b) => b[1] - a[1]),
      failures: f,
    };
  }, [data]);

  function exportCsv() {
    const rows = [
      "org_id,operation,module,outcome,occurred_at",
      ...data.map((e) =>
        [e.org_id, e.operation, e.module ?? "", e.outcome, e.occurred_at].join(","),
      ),
    ];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([rows.join("\n")], { type: "text/csv" }));
    a.download = "consommation.csv";
    a.click();
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label={t("totalOps")} value={data.length.toLocaleString()} sub={t("last30")} />
        <Stat
          label={t("failures")}
          value={failures.toLocaleString()}
          sub={data.length ? `${((failures / data.length) * 100).toFixed(1)} %` : "—"}
        />
        <Stat label={t("operations")} value={String(byOp.length)} sub={byOp[0]?.[0] ?? "—"} />
      </div>
      <div className="rounded-lg border bg-card p-4">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-medium">
            {t("operations")} · {t("last30")}
          </h3>
          {!compact && (
            <Button size="sm" variant="outline" onClick={exportCsv}>
              <Download className="h-4 w-4" />
              {t("exportCsv")}
            </Button>
          )}
        </div>
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={daily}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="day" fontSize={11} stroke="var(--muted-foreground)" />
              <YAxis fontSize={11} stroke="var(--muted-foreground)" width={40} />
              <Tooltip />
              <Bar dataKey="n" fill="var(--chart-1)" radius={[2, 2, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
      {!compact && (
        <div className="rounded-lg border bg-card p-4">
          <h3 className="mb-3 text-sm font-medium">{t("byOperation")}</h3>
          {byOp.length === 0 && <p className="text-sm text-muted-foreground">{t("noData")}</p>}
          <div className="space-y-2">
            {byOp.map(([op, n]) => (
              <div key={op} className="flex items-center gap-3 text-sm">
                <span className="w-32 font-mono">{op}</span>
                <div className="h-2 flex-1 rounded bg-muted">
                  <div
                    className="h-2 rounded bg-accent"
                    style={{ width: `${(n / byOp[0]![1]) * 100}%` }}
                  />
                </div>
                <span className="w-16 text-right font-mono">{n}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-1 font-mono text-2xl font-semibold">{value}</div>
      <div className="text-xs text-muted-foreground">{sub}</div>
    </div>
  );
}
