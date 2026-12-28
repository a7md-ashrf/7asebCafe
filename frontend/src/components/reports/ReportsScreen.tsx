"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "use-intl";
import { ReportFilters } from "@/components/reports/ReportFilters";
import { SalesBreakdowns } from "@/components/reports/SalesBreakdowns";
import { SalesSummaryCards } from "@/components/reports/SalesSummaryCards";
import { Alert } from "@/components/ui/alert";
import { AppIcon } from "@/components/ui/app-icon";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { toast } from "@/components/ui/toaster";
import { useAuth } from "@/lib/auth-store";
import { downloadTextFile } from "@/lib/download-csv";
import {
  calendarDayCount,
  isValidDateKey,
  localDateKey,
  resolvePresetRange,
  type ReportDatePreset,
} from "@/lib/report-dates";
import { reportsApi, type SalesReport, type SalesReportQuery } from "@/lib/reports-api";
import { useOrderErrorMessage } from "@/lib/use-order-error";

const MAX_REPORT_RANGE_DAYS = 366;

export function ReportsScreen() {
  const t = useTranslations("reportsPage");
  const auth = useAuth();
  const canView = auth.permissions.includes("reports.view");
  const describeError = useOrderErrorMessage();

  const [appliedQuery, setAppliedQuery] = useState<SalesReportQuery>({});
  const [fromInput, setFromInput] = useState("");
  const [toInput, setToInput] = useState("");
  const [activePreset, setActivePreset] = useState<ReportDatePreset | null>("last7");
  const [filterError, setFilterError] = useState<string | null>(null);
  const [report, setReport] = useState<SalesReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshCounter, setRefreshCounter] = useState(0);
  const [exporting, setExporting] = useState(false);
  const requestIdRef = useRef("");

  useEffect(() => {
    if (!canView) return;
    let active = true;
    const requestId = `${appliedQuery.from ?? ""}:${appliedQuery.to ?? ""}:${refreshCounter}`;
    requestIdRef.current = requestId;
    reportsApi
      .getSales(appliedQuery)
      .then((loaded) => {
        if (!active || requestIdRef.current !== requestId) return;
        setReport(loaded);
        setFromInput((previous) => previous || loaded.from);
        setToInput((previous) => previous || loaded.to);
        setLoading(false);
      })
      .catch((problem: unknown) => {
        if (!active || requestIdRef.current !== requestId) return;
        setLoadError(describeError(problem));
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [canView, appliedQuery, refreshCounter, describeError]);

  if (!canView) {
    return (
      <EmptyState
        icon={<AppIcon name="lock" className="h-5 w-5" />}
        title={t("accessDeniedTitle")}
        description={t("accessDeniedDescription")}
      />
    );
  }

  function handleRefresh(): void {
    setLoading(true);
    setLoadError(null);
    setRefreshCounter((value) => value + 1);
  }

  function handleApply(): void {
    const from = fromInput.trim();
    const to = toInput.trim();
    if (!isValidDateKey(from) || !isValidDateKey(to) || from > to) {
      setFilterError(t("filters.invalidRange"));
      return;
    }
    if (calendarDayCount(from, to) > MAX_REPORT_RANGE_DAYS) {
      setFilterError(t("filters.rangeTooLong"));
      return;
    }
    setFilterError(null);
    setActivePreset(null);
    setLoading(true);
    setLoadError(null);
    setAppliedQuery({ from, to });
  }

  function handlePreset(preset: ReportDatePreset): void {
    if (!report) return;
    const todayKey = localDateKey(new Date(), report.timezone);
    const range = resolvePresetRange(preset, todayKey);
    setFromInput(range.from);
    setToInput(range.to);
    setFilterError(null);
    setActivePreset(preset);
    setLoading(true);
    setLoadError(null);
    setAppliedQuery(range);
  }

  async function handleExport(): Promise<void> {
    if (!report || exporting) return;
    setExporting(true);
    try {
      const file = await reportsApi.exportSales({ from: report.from, to: report.to });
      downloadTextFile(file.fileName, file.csv);
      toast.success(t("export.exported"));
    } catch (problem) {
      toast.error(describeError(problem));
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black tracking-tight text-ink">{t("title")}</h2>
          <p className="mt-1.5 text-sm leading-6 text-muted">{t("description")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={loading} onClick={handleRefresh}>
            <AppIcon name="rotate-ccw" />
            {t("refresh")}
          </Button>
          <Button disabled={loading || exporting || !report} onClick={() => void handleExport()}>
            {exporting ? t("export.exporting") : t("export.action")}
          </Button>
        </div>
      </div>

      {report ? (
        <ReportFilters
          from={fromInput}
          to={toInput}
          timezone={report.timezone}
          activePreset={activePreset}
          disabled={loading}
          error={filterError}
          onFromChange={(value) => {
            setFromInput(value);
            setActivePreset(null);
            setFilterError(null);
          }}
          onToChange={(value) => {
            setToInput(value);
            setActivePreset(null);
            setFilterError(null);
          }}
          onApply={handleApply}
          onPreset={handlePreset}
        />
      ) : null}

      {loadError ? (
        <div className="space-y-3">
          <Alert variant="error">{loadError}</Alert>
          {!report ? (
            <Button variant="secondary" onClick={handleRefresh}>
              {t("retry")}
            </Button>
          ) : null}
        </div>
      ) : null}

      {!report && loading ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted">{t("loading")}</CardContent>
        </Card>
      ) : null}

      {report ? (
        <div
          aria-busy={loading}
          className={loading ? "space-y-5 opacity-60 transition-opacity" : "space-y-5"}
        >
          <SalesSummaryCards report={report} />
          <SalesBreakdowns report={report} />
        </div>
      ) : null}
    </div>
  );
}
