export const REPORT_DATE_PRESETS = ["today", "last7", "last30", "thisMonth"] as const;
export type ReportDatePreset = (typeof REPORT_DATE_PRESETS)[number];

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

function dateKeyFromUtcMs(ms: number): string {
  const date = new Date(ms);
  const year = String(date.getUTCFullYear()).padStart(4, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function utcMsFromDateKey(dateKey: string): number {
  const match = DATE_KEY_PATTERN.exec(dateKey);
  if (!match) return Number.NaN;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function isValidDateKey(value: string): boolean {
  const match = DATE_KEY_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1970 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  return dateKeyFromUtcMs(utcMsFromDateKey(dateKey) + days * DAY_MS);
}

export function calendarDayCount(from: string, to: string): number {
  return Math.round((utcMsFromDateKey(to) - utcMsFromDateKey(from)) / DAY_MS) + 1;
}

export function localDateKey(date: Date, timeZone: string): string {
  const values: Record<string, string> = {};
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== "literal") values[part.type] = part.value;
  }
  return `${values.year}-${values.month}-${values.day}`;
}

export function resolvePresetRange(
  preset: ReportDatePreset,
  todayKey: string,
): { from: string; to: string } {
  switch (preset) {
    case "today":
      return { from: todayKey, to: todayKey };
    case "last7":
      return { from: addDaysToDateKey(todayKey, -6), to: todayKey };
    case "last30":
      return { from: addDaysToDateKey(todayKey, -29), to: todayKey };
    case "thisMonth":
      return { from: `${todayKey.slice(0, 7)}-01`, to: todayKey };
  }
}

export function formatReportDate(dateKey: string, locale: string): string {
  const ms = utcMsFromDateKey(dateKey);
  if (Number.isNaN(ms)) return dateKey;
  const formatLocale = locale === "ar" ? "ar-EG-u-nu-latn" : "en-US";
  return new Intl.DateTimeFormat(formatLocale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(ms + 12 * 60 * 60 * 1000));
}
