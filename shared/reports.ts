import { toCsv } from "./csv";
import { ValidationError, type ValidationIssue } from "./errors";
import type { OrderType } from "./orders";
import type { PaymentMethodKind } from "./payments";

const REPORT_MAX_RANGE_DAYS = 366;
const REPORT_DEFAULT_RANGE_DAYS = 7;
export const REPORT_TOP_PRODUCTS_LIMIT = 10;

export interface SalesReportSummary {
  completedOrdersCount: number;
  itemsSold: number;
  subtotalMinor: number;
  discountsMinor: number;
  chargesMinor: number;
  taxMinor: number;
  salesMinor: number;
  refundsCount: number;
  refundsMinor: number;
  netSalesMinor: number;
  averageOrderMinor: number;
}

export interface SalesByOrderTypeRow {
  orderType: OrderType;
  ordersCount: number;
  itemsSold: number;
  salesMinor: number;
}

export interface SalesByPaymentMethodRow {
  methodName: string;
  methodKind: PaymentMethodKind;
  paymentsCount: number;
  paymentsMinor: number;
  refundsCount: number;
  refundsMinor: number;
  netMinor: number;
}

export interface SalesByDayRow {
  date: string;
  ordersCount: number;
  salesMinor: number;
  refundsMinor: number;
  netSalesMinor: number;
}

export interface TopProductRow {
  productName: string;
  variantName: string | null;
  quantity: number;
  revenueMinor: number;
}

export interface SalesReport {
  from: string;
  to: string;
  timezone: string;
  currency: string;
  generatedAt: string;
  summary: SalesReportSummary;
  byOrderType: SalesByOrderTypeRow[];
  byPaymentMethod: SalesByPaymentMethodRow[];
  byDay: SalesByDayRow[];
  topProducts: TopProductRow[];
}

export interface SalesReportExport {
  fileName: string;
  csv: string;
}

export interface SalesReportRange {
  from: string;
  to: string;
  startUtc: string;
  endUtc: string;
  days: string[];
}

export interface ZonedCalendar {
  localDateKey(instantMs: number): string;
  startOfLocalDayUtc(dateKey: string): number;
}

const DAY_MS = 86_400_000;
const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad(value: number, length: number): string {
  return String(value).padStart(length, "0");
}

function dateKeyFromEpochMs(ms: number): string {
  const date = new Date(ms);
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1, 2)}-${pad(date.getUTCDate(), 2)}`;
}

interface CalendarDateParts {
  year: number;
  month: number;
  day: number;
}

export function parseCalendarDateKey(value: string): CalendarDateParts | null {
  const match = DATE_KEY_PATTERN.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1970 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function calendarDayNumber(dateKey: string): number {
  const parts = parseCalendarDateKey(dateKey);
  if (!parts) throw new RangeError(`Invalid calendar date: ${dateKey}`);
  return Math.floor(Date.UTC(parts.year, parts.month - 1, parts.day) / DAY_MS);
}

export function addCalendarDays(dateKey: string, days: number): string {
  return dateKeyFromEpochMs((calendarDayNumber(dateKey) + days) * DAY_MS);
}

export function listCalendarDays(from: string, to: string): string[] {
  const start = calendarDayNumber(from);
  const end = calendarDayNumber(to);
  const days: string[] = [];
  for (let day = start; day <= end; day += 1) {
    days.push(dateKeyFromEpochMs(day * DAY_MS));
  }
  return days;
}

function createPartsFormatter(timeZone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

function localDateKeyAt(utcMs: number, formatter: Intl.DateTimeFormat): string {
  const values: Record<string, string> = {};
  for (const part of formatter.formatToParts(new Date(utcMs))) {
    if (part.type !== "literal") values[part.type] = part.value;
  }
  return `${values.year}-${values.month}-${values.day}`;
}

const BOUNDARY_SEARCH_WINDOW_MS = 24 * 60 * 60 * 1000;

export function createZonedCalendar(timeZone: string): ZonedCalendar {
  const formatter = createPartsFormatter(timeZone);
  return {
    localDateKey(instantMs: number): string {
      return localDateKeyAt(instantMs, formatter);
    },
    startOfLocalDayUtc(dateKey: string): number {
      if (parseCalendarDateKey(dateKey) === null) {
        throw new RangeError(`Invalid calendar date: ${dateKey}`);
      }
      const targetLocalAsUtc = calendarDayNumber(dateKey) * DAY_MS;
      let low = targetLocalAsUtc - BOUNDARY_SEARCH_WINDOW_MS;
      let high = targetLocalAsUtc + BOUNDARY_SEARCH_WINDOW_MS;
      while (high - low > 1) {
        const middle = low + Math.floor((high - low) / 2);
        if (localDateKeyAt(middle, formatter) < dateKey) {
          low = middle;
        } else {
          high = middle;
        }
      }
      return high;
    },
  };
}

function parseQueryDate(
  value: unknown,
  field: "from" | "to",
  issues: ValidationIssue[],
): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || parseCalendarDateKey(value) === null) {
    issues.push({ field, message: "Must be a valid calendar date (YYYY-MM-DD)" });
    return undefined;
  }
  return value;
}

export function resolveSalesReportRange(
  rawQuery: unknown,
  options: { now: Date; timezone: string },
): SalesReportRange {
  const query =
    typeof rawQuery === "object" && rawQuery !== null && !Array.isArray(rawQuery)
      ? (rawQuery as Record<string, unknown>)
      : {};
  const issues: ValidationIssue[] = [];
  const requestedFrom = parseQueryDate(query.from, "from", issues);
  const requestedTo = parseQueryDate(query.to, "to", issues);
  if (issues.length > 0) throw new ValidationError(issues);

  const calendar = createZonedCalendar(options.timezone);
  const fallbackTo = calendar.localDateKey(options.now.getTime());
  const to = requestedTo ?? fallbackTo;
  const from = requestedFrom ?? addCalendarDays(to, -(REPORT_DEFAULT_RANGE_DAYS - 1));

  const fromDay = calendarDayNumber(from);
  const toDay = calendarDayNumber(to);
  if (fromDay > toDay) {
    throw new ValidationError([{ field: "from", message: "Must not be after the end date" }]);
  }
  if (toDay - fromDay + 1 > REPORT_MAX_RANGE_DAYS) {
    throw new ValidationError([
      { field: "to", message: `Range must be ${REPORT_MAX_RANGE_DAYS} days or fewer` },
    ]);
  }

  const startUtc = new Date(calendar.startOfLocalDayUtc(from)).toISOString();
  const endUtc = new Date(calendar.startOfLocalDayUtc(addCalendarDays(to, 1))).toISOString();
  return { from, to, startUtc, endUtc, days: listCalendarDays(from, to) };
}

export function formatMinorAsMajor(minor: number): string {
  const sign = minor < 0 ? "-" : "";
  const absolute = Math.abs(minor);
  return `${sign}${Math.floor(absolute / 100)}.${pad(absolute % 100, 2)}`;
}

function emptyRow(columnCount: number): string[] {
  return Array.from({ length: columnCount }, () => "");
}

function summaryRows(report: SalesReport): string[][] {
  const summary = report.summary;
  return [
    ["Completed orders", String(summary.completedOrdersCount)],
    ["Items sold", String(summary.itemsSold)],
    ["Subtotal", formatMinorAsMajor(summary.subtotalMinor)],
    ["Discounts", formatMinorAsMajor(summary.discountsMinor)],
    ["Charges", formatMinorAsMajor(summary.chargesMinor)],
    ["Tax", formatMinorAsMajor(summary.taxMinor)],
    ["Sales", formatMinorAsMajor(summary.salesMinor)],
    ["Refunds count", String(summary.refundsCount)],
    ["Refunds", formatMinorAsMajor(summary.refundsMinor)],
    ["Net sales", formatMinorAsMajor(summary.netSalesMinor)],
    ["Average order", formatMinorAsMajor(summary.averageOrderMinor)],
  ];
}

function orderTypeRows(report: SalesReport): string[][] {
  return report.byOrderType.map((row) => [
    row.orderType,
    String(row.ordersCount),
    String(row.itemsSold),
    formatMinorAsMajor(row.salesMinor),
  ]);
}

function paymentMethodRows(report: SalesReport): string[][] {
  return report.byPaymentMethod.map((row) => [
    row.methodName,
    row.methodKind,
    String(row.paymentsCount),
    formatMinorAsMajor(row.paymentsMinor),
    String(row.refundsCount),
    formatMinorAsMajor(row.refundsMinor),
    formatMinorAsMajor(row.netMinor),
  ]);
}

function dayRows(report: SalesReport): string[][] {
  return report.byDay.map((row) => [
    row.date,
    String(row.ordersCount),
    formatMinorAsMajor(row.salesMinor),
    formatMinorAsMajor(row.refundsMinor),
    formatMinorAsMajor(row.netSalesMinor),
  ]);
}

function topProductRows(report: SalesReport): string[][] {
  return report.topProducts.map((row) => [
    row.productName,
    row.variantName ?? "",
    String(row.quantity),
    formatMinorAsMajor(row.revenueMinor),
  ]);
}

export function buildSalesReportCsv(report: SalesReport): string {
  const rows: string[][] = [
    ["Sales report"],
    ["From", report.from],
    ["To", report.to],
    ["Timezone", report.timezone],
    ["Currency", report.currency],
    ["Generated at", report.generatedAt],
    emptyRow(2),
    ["Summary"],
    ["Metric", "Value"],
    ...summaryRows(report),
    emptyRow(2),
    ["Sales by day"],
    ["Date", "Orders", "Sales", "Refunds", "Net sales"],
    ...dayRows(report),
    emptyRow(2),
    ["By order type"],
    ["Order type", "Orders", "Items sold", "Sales"],
    ...orderTypeRows(report),
    emptyRow(2),
    ["By payment method"],
    ["Method", "Kind", "Payments", "Payments total", "Refunds", "Refunds total", "Net"],
    ...paymentMethodRows(report),
    emptyRow(2),
    ["Top products"],
    ["Product", "Variant", "Quantity", "Revenue"],
    ...topProductRows(report),
  ];
  return toCsv(rows);
}

export function buildSalesReportExport(report: SalesReport): SalesReportExport {
  return {
    fileName: `sales-report-${report.from}-to-${report.to}.csv`,
    csv: buildSalesReportCsv(report),
  };
}
