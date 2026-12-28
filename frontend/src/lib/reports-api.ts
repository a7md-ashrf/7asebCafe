import { apiClient, type ApiClient } from "./api-client";
import type { OrderType, PaymentMethodKind } from "./orders-api";

export interface SalesReportQuery {
  from?: string;
  to?: string;
}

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

function queryString(query: SalesReportQuery): string {
  const params = new URLSearchParams();
  if (query.from) params.set("from", query.from);
  if (query.to) params.set("to", query.to);
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export function createReportsApi(client: ApiClient = apiClient) {
  return {
    async getSales(query: SalesReportQuery = {}): Promise<SalesReport> {
      const response = await client.request<{ report: SalesReport }>(
        `/api/reports/sales${queryString(query)}`,
      );
      return response.report;
    },
    async exportSales(query: SalesReportQuery = {}): Promise<SalesReportExport> {
      return client.request<SalesReportExport>(`/api/reports/sales/export${queryString(query)}`);
    },
  };
}

export const reportsApi = createReportsApi();
