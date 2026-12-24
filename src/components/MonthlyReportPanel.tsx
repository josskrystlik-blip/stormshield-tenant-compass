import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { consoleMonthlyOpsQuery } from "@/lib/console-api";
import type { ConsoleOrg } from "@/lib/console-types";
import { buildMonthlyReport, monthlyReportToCsv } from "@/lib/monthly-report";
import { monthRangeUtc, recentMonthKeys } from "@/lib/quota-rules";
import { useT } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { QuotaBadge } from "@/components/QuotaBadge";
import { Download, FileText, Printer } from "lucide-react";

export function MonthlyReportPanel({ orgs }: { orgs: ConsoleOrg[] }) {
  const { t } = useT();
  const months = useMemo(() => recentMonthKeys(6), []);
  const [month, setMonth] = useState(months[0] ?? monthRangeUtc().key);
  const customerIds = useMemo(
    () => orgs.filter((o) => o.kind === "customer").map((o) => o.id),
    [orgs],
  );

  const { data: opsByOrg = {}, isPending } = useQuery({
    ...consoleMonthlyOpsQuery(customerIds, month),
    enabled: customerIds.length > 0,
  });

  const report = useMemo(() => buildMonthlyReport(month, orgs, opsByOrg), [month, orgs, opsByOrg]);

  function downloadCsv() {
    const csv = monthlyReportToCsv(report);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `sep-monthly-report-${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="space-y-4 rounded-lg border bg-card p-4 sm:p-5 print:border-0 print:p-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-primary print:hidden" />
            <h2 className="text-sm font-semibold">{t("monthlyReportTitle")}</h2>
          </div>
          <p className="text-xs text-muted-foreground print:hidden">{t("monthlyReportDesc")}</p>
        </div>
        <div className="flex flex-wrap items-end gap-2 print:hidden">
          <div className="space-y-1">
            <Label htmlFor="report-month-select" className="sr-only">
              {t("reportMonth")}
            </Label>
            <Select value={month} onValueChange={setMonth}>
              <SelectTrigger id="report-month-select" className="h-9 w-36 font-mono text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {months.map((m) => (
                  <SelectItem key={m} value={m} className="font-mono text-xs">
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button size="sm" variant="outline" onClick={downloadCsv} disabled={isPending}>
            <Download className="h-4 w-4" />
            {t("downloadCsv")}
          </Button>
          <Button size="sm" variant="outline" onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            {t("printReport")}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded border bg-background/60 p-3">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">
            {t("reportSummaryTotalOps")}
          </div>
          <div className="mt-1 font-mono text-xl font-semibold">
            {report.totalOps.toLocaleString()}
          </div>
        </div>
        <div className="rounded border bg-background/60 p-3">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">
            {t("reportSummaryQuota")}
          </div>
          <div className="mt-1 font-mono text-xl font-semibold">
            {report.totalQuotaOps != null ? report.totalQuotaOps.toLocaleString() : t("unlimited")}
          </div>
        </div>
        <div className="rounded border bg-background/60 p-3">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">
            {t("reportSummaryAlerts")}
          </div>
          <div className="mt-1 font-mono text-xl font-semibold">
            {report.warningCount} / {report.exceededCount}
          </div>
        </div>
      </div>

      <div className="overflow-x-auto rounded border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("partner")}</TableHead>
              <TableHead>{t("customer")}</TableHead>
              <TableHead className="text-right">{t("operations")}</TableHead>
              <TableHead className="text-right">{t("quota")}</TableHead>
              <TableHead>{t("status")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {report.rows.map((r) => (
              <TableRow key={r.orgId}>
                <TableCell className="text-muted-foreground">{r.partnerName}</TableCell>
                <TableCell className="font-medium">{r.orgName}</TableCell>
                <TableCell className="text-right font-mono">{r.usedOps.toLocaleString()}</TableCell>
                <TableCell className="text-right font-mono">
                  {r.quotaOps != null ? r.quotaOps.toLocaleString() : "—"}
                </TableCell>
                <TableCell>
                  <QuotaBadge level={r.alertLevel} percent={r.percent} />
                </TableCell>
              </TableRow>
            ))}
            {report.rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-4 text-center text-muted-foreground">
                  {t("noData")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
