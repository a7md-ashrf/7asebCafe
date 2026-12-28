import { ORDER_TYPES, type OrderType } from "../../../shared/orders";
import type { PaymentMethodKind } from "../../../shared/payments";
import {
  buildSalesReportExport,
  createZonedCalendar,
  REPORT_TOP_PRODUCTS_LIMIT,
  resolveSalesReportRange,
  type SalesByDayRow,
  type SalesByOrderTypeRow,
  type SalesByPaymentMethodRow,
  type SalesReport,
  type SalesReportExport,
  type SalesReportRange,
  type SalesReportSummary,
  type TopProductRow,
  type ZonedCalendar,
} from "../../../shared/reports";
import type { SqliteDatabase } from "../../db/connection";
import { getAppSettings } from "../settings-service";

export interface SalesReportOptions {
  now?: Date;
}

interface CompletedTotalsRow {
  orders_count: number;
  sales_minor: number;
  subtotal_minor: number;
  discounts_minor: number;
  charges_minor: number;
  tax_minor: number;
}

interface RefundTotalsRow {
  refunds_count: number;
  refunds_minor: number;
}

interface OrderTypeTotalsRow {
  order_type: OrderType;
  orders_count: number;
  sales_minor: number;
}

interface OrderTypeItemsRow {
  order_type: OrderType;
  items_sold: number;
}

interface PaymentMethodTotalsRow {
  method_name: string;
  method_kind: PaymentMethodKind;
  payments_count: number;
  payments_minor: number;
  refunds_count: number;
  refunds_minor: number;
  net_minor: number;
}

interface TimestampAmountRow {
  timestamp: string;
  amount_minor: number;
}

interface TopProductQueryRow {
  product_name: string;
  variant_name: string | null;
  quantity: number;
  revenue_minor: number;
}

function loadCompletedTotals(
  database: SqliteDatabase,
  startUtc: string,
  endUtc: string,
): CompletedTotalsRow {
  return database
    .prepare(
      `SELECT COUNT(*) AS orders_count,
        COALESCE(SUM(total_minor), 0) AS sales_minor,
        COALESCE(SUM(subtotal_minor), 0) AS subtotal_minor,
        COALESCE(SUM(discount_minor), 0) AS discounts_minor,
        COALESCE(SUM(charges_total_minor), 0) AS charges_minor,
        COALESCE(SUM(tax_minor), 0) AS tax_minor
       FROM orders
       WHERE status = 'completed' AND completed_at >= ? AND completed_at < ?`,
    )
    .get(startUtc, endUtc) as CompletedTotalsRow;
}

function loadItemsSold(database: SqliteDatabase, startUtc: string, endUtc: string): number {
  const row = database
    .prepare(
      `SELECT COALESCE(SUM(oi.quantity), 0) AS items_sold
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.status = 'completed' AND o.completed_at >= ? AND o.completed_at < ?`,
    )
    .get(startUtc, endUtc) as { items_sold: number };
  return row.items_sold;
}

function loadRefundTotals(
  database: SqliteDatabase,
  startUtc: string,
  endUtc: string,
): RefundTotalsRow {
  return database
    .prepare(
      `SELECT COUNT(*) AS refunds_count, COALESCE(SUM(amount_minor), 0) AS refunds_minor
       FROM order_refunds
       WHERE created_at >= ? AND created_at < ?`,
    )
    .get(startUtc, endUtc) as RefundTotalsRow;
}

function loadByOrderType(
  database: SqliteDatabase,
  startUtc: string,
  endUtc: string,
): SalesByOrderTypeRow[] {
  const totals = database
    .prepare(
      `SELECT order_type, COUNT(*) AS orders_count, COALESCE(SUM(total_minor), 0) AS sales_minor
       FROM orders
       WHERE status = 'completed' AND completed_at >= ? AND completed_at < ?
       GROUP BY order_type`,
    )
    .all(startUtc, endUtc) as OrderTypeTotalsRow[];
  const items = database
    .prepare(
      `SELECT o.order_type, COALESCE(SUM(oi.quantity), 0) AS items_sold
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.status = 'completed' AND o.completed_at >= ? AND o.completed_at < ?
       GROUP BY o.order_type`,
    )
    .all(startUtc, endUtc) as OrderTypeItemsRow[];
  const totalsByType = new Map(totals.map((row) => [row.order_type, row]));
  const itemsByType = new Map(items.map((row) => [row.order_type, row.items_sold]));
  return ORDER_TYPES.map((orderType) => ({
    orderType,
    ordersCount: totalsByType.get(orderType)?.orders_count ?? 0,
    itemsSold: itemsByType.get(orderType) ?? 0,
    salesMinor: totalsByType.get(orderType)?.sales_minor ?? 0,
  }));
}

function loadByPaymentMethod(
  database: SqliteDatabase,
  startUtc: string,
  endUtc: string,
): SalesByPaymentMethodRow[] {
  const rows = database
    .prepare(
      `SELECT method_name, method_kind,
        SUM(payments_count) AS payments_count,
        SUM(payments_minor) AS payments_minor,
        SUM(refunds_count) AS refunds_count,
        SUM(refunds_minor) AS refunds_minor,
        SUM(payments_minor) - SUM(refunds_minor) AS net_minor
       FROM (
         SELECT method_name, method_kind,
           COUNT(*) AS payments_count, SUM(amount_minor) AS payments_minor,
           0 AS refunds_count, 0 AS refunds_minor
         FROM order_payments
         WHERE created_at >= ? AND created_at < ?
         GROUP BY method_name, method_kind
         UNION ALL
         SELECT method_name, method_kind,
           0 AS payments_count, 0 AS payments_minor,
           COUNT(*) AS refunds_count, SUM(amount_minor) AS refunds_minor
         FROM order_refunds
         WHERE created_at >= ? AND created_at < ?
         GROUP BY method_name, method_kind
       )
       GROUP BY method_name, method_kind
       ORDER BY net_minor DESC, payments_minor DESC,
         method_name COLLATE NOCASE ASC, method_kind ASC`,
    )
    .all(startUtc, endUtc, startUtc, endUtc) as PaymentMethodTotalsRow[];
  return rows.map((row) => ({
    methodName: row.method_name,
    methodKind: row.method_kind,
    paymentsCount: row.payments_count,
    paymentsMinor: row.payments_minor,
    refundsCount: row.refunds_count,
    refundsMinor: row.refunds_minor,
    netMinor: row.net_minor,
  }));
}

function loadByDay(
  database: SqliteDatabase,
  range: SalesReportRange,
  calendar: ZonedCalendar,
): SalesByDayRow[] {
  const completed = database
    .prepare(
      `SELECT completed_at AS timestamp, total_minor AS amount_minor
       FROM orders
       WHERE status = 'completed' AND completed_at >= ? AND completed_at < ?`,
    )
    .all(range.startUtc, range.endUtc) as TimestampAmountRow[];
  const refunds = database
    .prepare(
      `SELECT created_at AS timestamp, amount_minor
       FROM order_refunds
       WHERE created_at >= ? AND created_at < ?`,
    )
    .all(range.startUtc, range.endUtc) as TimestampAmountRow[];

  const dayRows: SalesByDayRow[] = range.days.map((date) => ({
    date,
    ordersCount: 0,
    salesMinor: 0,
    refundsMinor: 0,
    netSalesMinor: 0,
  }));
  const byDate = new Map(dayRows.map((row) => [row.date, row]));
  for (const row of completed) {
    const entry = byDate.get(calendar.localDateKey(Date.parse(row.timestamp)));
    if (!entry) continue;
    entry.ordersCount += 1;
    entry.salesMinor += row.amount_minor;
  }
  for (const row of refunds) {
    const entry = byDate.get(calendar.localDateKey(Date.parse(row.timestamp)));
    if (!entry) continue;
    entry.refundsMinor += row.amount_minor;
  }
  for (const row of dayRows) {
    row.netSalesMinor = row.salesMinor - row.refundsMinor;
  }
  return dayRows;
}

function loadTopProducts(
  database: SqliteDatabase,
  startUtc: string,
  endUtc: string,
): TopProductRow[] {
  const rows = database
    .prepare(
      `SELECT oi.product_name,
        oi.variant_name,
        COALESCE(SUM(oi.quantity), 0) AS quantity,
        COALESCE(SUM(
          oi.unit_price_minor * oi.quantity +
          COALESCE((
            SELECT SUM(a.price_minor * a.quantity)
            FROM order_item_addons a
            WHERE a.order_item_id = oi.id
          ), 0) * oi.quantity
        ), 0) AS revenue_minor
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.status = 'completed' AND o.completed_at >= ? AND o.completed_at < ?
       GROUP BY oi.product_name, oi.variant_name
       ORDER BY revenue_minor DESC, quantity DESC,
         oi.product_name COLLATE NOCASE ASC,
         COALESCE(oi.variant_name, '') COLLATE NOCASE ASC
       LIMIT ?`,
    )
    .all(startUtc, endUtc, REPORT_TOP_PRODUCTS_LIMIT) as TopProductQueryRow[];
  return rows.map((row) => ({
    productName: row.product_name,
    variantName: row.variant_name,
    quantity: row.quantity,
    revenueMinor: row.revenue_minor,
  }));
}

function buildSummary(
  totals: CompletedTotalsRow,
  itemsSold: number,
  refunds: RefundTotalsRow,
): SalesReportSummary {
  const averageOrderMinor =
    totals.orders_count > 0 ? Math.round(totals.sales_minor / totals.orders_count) : 0;
  return {
    completedOrdersCount: totals.orders_count,
    itemsSold,
    subtotalMinor: totals.subtotal_minor,
    discountsMinor: totals.discounts_minor,
    chargesMinor: totals.charges_minor,
    taxMinor: totals.tax_minor,
    salesMinor: totals.sales_minor,
    refundsCount: refunds.refunds_count,
    refundsMinor: refunds.refunds_minor,
    netSalesMinor: totals.sales_minor - refunds.refunds_minor,
    averageOrderMinor,
  };
}

export function getSalesReport(
  database: SqliteDatabase,
  rawQuery: unknown,
  options: SalesReportOptions = {},
): SalesReport {
  const settings = getAppSettings(database);
  const now = options.now ?? new Date();
  const range = resolveSalesReportRange(rawQuery, {
    now,
    timezone: settings.timezone,
  });
  const calendar = createZonedCalendar(settings.timezone);
  const totals = loadCompletedTotals(database, range.startUtc, range.endUtc);
  const itemsSold = loadItemsSold(database, range.startUtc, range.endUtc);
  const refunds = loadRefundTotals(database, range.startUtc, range.endUtc);

  return {
    from: range.from,
    to: range.to,
    timezone: settings.timezone,
    currency: settings.currency,
    generatedAt: now.toISOString(),
    summary: buildSummary(totals, itemsSold, refunds),
    byOrderType: loadByOrderType(database, range.startUtc, range.endUtc),
    byPaymentMethod: loadByPaymentMethod(database, range.startUtc, range.endUtc),
    byDay: loadByDay(database, range, calendar),
    topProducts: loadTopProducts(database, range.startUtc, range.endUtc),
  };
}

export function exportSalesReport(
  database: SqliteDatabase,
  rawQuery: unknown,
  options: SalesReportOptions = {},
): SalesReportExport {
  return buildSalesReportExport(getSalesReport(database, rawQuery, options));
}
