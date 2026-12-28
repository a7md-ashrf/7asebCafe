"use client";

import { useTranslations } from "use-intl";
import { Card, CardContent } from "@/components/ui/card";
import { Money } from "@/components/ui/money";
import type { SalesReport } from "@/lib/reports-api";

export function SalesSummaryCards({ report }: { report: SalesReport }) {
  const t = useTranslations("reportsPage");
  const summary = report.summary;
  const currency = report.currency;

  return (
    <section className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold text-muted">{t("summary.sales")}</p>
            <Money
              amount={summary.salesMinor / 100}
              currency={currency}
              className="mt-2 text-2xl font-black text-ink"
            />
            <p className="mt-1 text-xs text-muted">
              {t("summary.ordersCaption", { count: summary.completedOrdersCount })}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold text-muted">{t("summary.netSales")}</p>
            <Money
              amount={summary.netSalesMinor / 100}
              currency={currency}
              className="mt-2 text-2xl font-black text-ink"
            />
            <p className="mt-1 text-xs text-muted">
              {t("summary.refundsCaption", { count: summary.refundsCount })}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold text-muted">{t("summary.averageOrder")}</p>
            <Money
              amount={summary.averageOrderMinor / 100}
              currency={currency}
              className="mt-2 text-2xl font-black text-ink"
            />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold text-muted">{t("summary.refunds")}</p>
            <Money
              amount={summary.refundsMinor / 100}
              currency={currency}
              className="mt-2 text-2xl font-black text-ink"
            />
            <p className="mt-1 text-xs text-muted">
              {t("summary.refundsCaption", { count: summary.refundsCount })}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="grid grid-cols-2 gap-4 p-4 sm:grid-cols-4">
          <div>
            <p className="text-xs font-semibold text-muted">{t("summary.itemsSold")}</p>
            <p className="mt-1.5 text-lg font-black tabular-nums text-ink">{summary.itemsSold}</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-muted">{t("summary.discounts")}</p>
            <Money
              amount={summary.discountsMinor / 100}
              currency={currency}
              className="mt-1.5 text-lg font-black text-ink"
            />
          </div>
          <div>
            <p className="text-xs font-semibold text-muted">{t("summary.charges")}</p>
            <Money
              amount={summary.chargesMinor / 100}
              currency={currency}
              className="mt-1.5 text-lg font-black text-ink"
            />
          </div>
          <div>
            <p className="text-xs font-semibold text-muted">{t("summary.tax")}</p>
            <Money
              amount={summary.taxMinor / 100}
              currency={currency}
              className="mt-1.5 text-lg font-black text-ink"
            />
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
