"use client";

import { useTranslations } from "use-intl";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { REPORT_DATE_PRESETS, type ReportDatePreset } from "@/lib/report-dates";

interface ReportFiltersProps {
  from: string;
  to: string;
  timezone: string;
  activePreset: ReportDatePreset | null;
  disabled: boolean;
  error: string | null;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  onApply: () => void;
  onPreset: (preset: ReportDatePreset) => void;
}

export function ReportFilters({
  from,
  to,
  timezone,
  activePreset,
  disabled,
  error,
  onFromChange,
  onToChange,
  onApply,
  onPreset,
}: ReportFiltersProps) {
  const t = useTranslations("reportsPage");

  return (
    <section className="space-y-3 rounded-2xl border border-line bg-surface p-4 shadow-brand-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-extrabold text-ink">{t("filters.title")}</h3>
        <span className="text-xs text-muted">{t("filters.timezone", { timezone })}</span>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-wrap gap-2">
          {REPORT_DATE_PRESETS.map((preset) => (
            <Button
              key={preset}
              variant={activePreset === preset ? "primary" : "secondary"}
              aria-pressed={activePreset === preset}
              disabled={disabled}
              onClick={() => onPreset(preset)}
            >
              {t(`filters.presets.${preset}`)}
            </Button>
          ))}
        </div>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            onApply();
          }}
          noValidate
        >
          <div className="space-y-1.5">
            <Label htmlFor="report-from">{t("filters.from")}</Label>
            <Input
              id="report-from"
              type="date"
              dir="ltr"
              className="w-44 tabular-nums"
              value={from}
              disabled={disabled}
              onChange={(event) => onFromChange(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="report-to">{t("filters.to")}</Label>
            <Input
              id="report-to"
              type="date"
              dir="ltr"
              className="w-44 tabular-nums"
              value={to}
              disabled={disabled}
              onChange={(event) => onToChange(event.target.value)}
            />
          </div>
          <Button type="submit" variant="secondary" disabled={disabled}>
            {t("filters.apply")}
          </Button>
        </form>
      </div>
      {error ? <Alert variant="error">{error}</Alert> : null}
    </section>
  );
}
