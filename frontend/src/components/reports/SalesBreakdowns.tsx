"use client";

import type { ReactNode } from "react";
import { useLocale, useTranslations } from "use-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Money } from "@/components/ui/money";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatReportDate } from "@/lib/report-dates";
import type { SalesReport } from "@/lib/reports-api";

function SectionCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function DailySalesChart({ report }: { report: SalesReport }) {
  const t = useTranslations("reportsPage");
  const locale = useLocale();
  const maxSales = Math.max(...report.byDay.map((day) => day.salesMinor), 0);
  if (maxSales <= 0) {
    return <p className="text-sm text-muted">{t("daily.empty")}</p>;
  }
  const firstDay = report.byDay[0]?.date;
  const lastDay = report.byDay.at(-1)?.date;

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto pb-1">
        <div
          role="img"
          aria-label={t("daily.chartLabel")}
          className="flex h-36 min-w-full items-end gap-1.5"
        >
          {report.byDay.map((day) => {
            const heightPercent =
              day.salesMinor > 0 ? Math.max(4, Math.round((day.salesMinor / maxSales) * 100)) : 0;
            return (
              <div
                key={day.date}
                title={day.date}
                className="flex h-full min-w-6 flex-1 flex-col items-center justify-end"
              >
                <div
                  className="w-full max-w-16 rounded-t-lg bg-accent/80"
                  style={{ height: `${heightPercent}%` }}
                  aria-hidden="true"
                />
              </div>
            );
          })}
        </div>
      </div>
      {firstDay && lastDay ? (
        <div className="flex justify-between text-xs text-muted">
          <span>{formatReportDate(firstDay, locale)}</span>
          <span>{formatReportDate(lastDay, locale)}</span>
        </div>
      ) : null}
    </div>
  );
}

function DailySalesTable({ report }: { report: SalesReport }) {
  const t = useTranslations("reportsPage");
  const locale = useLocale();
  const currency = report.currency;

  return (
    <div className="mt-4 max-h-72 overflow-y-auto rounded-2xl">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("columns.date")}</TableHead>
            <TableHead>{t("columns.orders")}</TableHead>
            <TableHead>{t("columns.sales")}</TableHead>
            <TableHead>{t("columns.refunds")}</TableHead>
            <TableHead>{t("columns.net")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {report.byDay.map((day) => (
            <TableRow key={day.date}>
              <TableCell className="whitespace-nowrap text-sm">
                {formatReportDate(day.date, locale)}
              </TableCell>
              <TableCell className="whitespace-nowrap tabular-nums">{day.ordersCount}</TableCell>
              <TableCell className="whitespace-nowrap">
                <Money amount={day.salesMinor / 100} currency={currency} />
              </TableCell>
              <TableCell className="whitespace-nowrap">
                <Money amount={day.refundsMinor / 100} currency={currency} />
              </TableCell>
              <TableCell className="whitespace-nowrap font-semibold">
                <Money amount={day.netSalesMinor / 100} currency={currency} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function DailySalesPanel({ report }: { report: SalesReport }) {
  const t = useTranslations("reportsPage");
  return (
    <SectionCard title={t("daily.title")}>
      <DailySalesChart report={report} />
      <DailySalesTable report={report} />
    </SectionCard>
  );
}

function OrderTypePanel({ report }: { report: SalesReport }) {
  const t = useTranslations("reportsPage");
  const labels = useTranslations("orderLabels.types");
  const currency = report.currency;

  return (
    <SectionCard title={t("orderTypes.title")}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("columns.orderType")}</TableHead>
            <TableHead>{t("columns.orders")}</TableHead>
            <TableHead>{t("columns.itemsSold")}</TableHead>
            <TableHead>{t("columns.sales")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {report.byOrderType.map((row) => (
            <TableRow key={row.orderType}>
              <TableCell className="font-semibold">{labels(row.orderType)}</TableCell>
              <TableCell className="whitespace-nowrap tabular-nums">{row.ordersCount}</TableCell>
              <TableCell className="whitespace-nowrap tabular-nums">{row.itemsSold}</TableCell>
              <TableCell className="whitespace-nowrap">
                <Money amount={row.salesMinor / 100} currency={currency} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </SectionCard>
  );
}

function PaymentMethodPanel({ report }: { report: SalesReport }) {
  const t = useTranslations("reportsPage");
  const labels = useTranslations("orderLabels.paymentKinds");
  const currency = report.currency;

  return (
    <SectionCard title={t("paymentMethods.title")}>
      {report.byPaymentMethod.length === 0 ? (
        <p className="text-sm text-muted">{t("paymentMethods.empty")}</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("columns.method")}</TableHead>
              <TableHead>{t("columns.payments")}</TableHead>
              <TableHead>{t("columns.collected")}</TableHead>
              <TableHead>{t("columns.refunded")}</TableHead>
              <TableHead>{t("columns.net")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {report.byPaymentMethod.map((row) => (
              <TableRow key={`${row.methodKind}:${row.methodName}`}>
                <TableCell>
                  <div className="font-semibold text-ink">{row.methodName}</div>
                  <div className="text-xs text-muted">{labels(row.methodKind)}</div>
                </TableCell>
                <TableCell className="whitespace-nowrap tabular-nums">
                  {row.paymentsCount}
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  <Money amount={row.paymentsMinor / 100} currency={currency} />
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  <Money amount={row.refundsMinor / 100} currency={currency} />
                </TableCell>
                <TableCell className="whitespace-nowrap font-semibold">
                  <Money
                    amount={row.netMinor / 100}
                    currency={currency}
                    className={row.netMinor < 0 ? "text-danger" : undefined}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </SectionCard>
  );
}

function TopProductsPanel({ report }: { report: SalesReport }) {
  const t = useTranslations("reportsPage");
  const currency = report.currency;

  return (
    <SectionCard title={t("topProducts.title")}>
      {report.topProducts.length === 0 ? (
        <p className="text-sm text-muted">{t("topProducts.empty")}</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("columns.product")}</TableHead>
              <TableHead>{t("columns.variant")}</TableHead>
              <TableHead>{t("columns.quantity")}</TableHead>
              <TableHead>{t("columns.revenue")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {report.topProducts.map((row) => (
              <TableRow key={`${row.productName}:${row.variantName ?? ""}`}>
                <TableCell className="font-semibold">{row.productName}</TableCell>
                <TableCell className="text-sm text-muted">{row.variantName ?? "—"}</TableCell>
                <TableCell className="whitespace-nowrap tabular-nums">{row.quantity}</TableCell>
                <TableCell className="whitespace-nowrap">
                  <Money amount={row.revenueMinor / 100} currency={currency} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </SectionCard>
  );
}

export function SalesBreakdowns({ report }: { report: SalesReport }) {
  return (
    <div className="space-y-5">
      <DailySalesPanel report={report} />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <OrderTypePanel report={report} />
        <PaymentMethodPanel report={report} />
      </div>
      <TopProductsPanel report={report} />
    </div>
  );
}
