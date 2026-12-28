"use client";

import { useTranslations } from "use-intl";
import { OrderStatusBadge } from "@/components/orders/OrderBadges";
import { AppIcon } from "@/components/ui/app-icon";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Money } from "@/components/ui/money";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { basisPointsToPercentInput } from "@/lib/amount";
import type { Customer } from "@/lib/customers-api";
import type { Order, OrderItem } from "@/lib/orders-api";

interface WaiterOrderPanelProps {
  order: Order;
  currency: string;
  busy: boolean;
  customers: Customer[];
  onBack: () => void;
  onCustomerChange: (customerId: string | null) => void;
  onIncrement: (item: OrderItem) => void;
  onDecrement: (item: OrderItem) => void;
  onEditItem: (item: OrderItem) => void;
  onRemoveItem: (item: OrderItem) => void;
  onHold: () => void;
  onCancel: () => void;
}

export function WaiterOrderPanel({
  order,
  currency,
  busy,
  customers,
  onBack,
  onCustomerChange,
  onIncrement,
  onDecrement,
  onEditItem,
  onRemoveItem,
  onHold,
  onCancel,
}: WaiterOrderPanelProps) {
  const t = useTranslations("posPage");
  const w = useTranslations("waiterPage");
  const netPaid = order.amountPaidMinor - order.amountRefundedMinor;
  const editable = order.status === "open" && netPaid === 0;

  return (
    <Card className="flex h-full flex-col lg:max-h-[calc(100vh-13rem)]">
      <CardHeader className="space-y-3">
        <Button
          variant="secondary"
          size="sm"
          className="self-start"
          onClick={onBack}
          disabled={busy}
        >
          <AppIcon name="boxes" />
          {w("backToTables")}
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-base font-black text-ink">
            {w("tableLabel")}: {order.tableName ?? "—"}
          </span>
          <OrderStatusBadge status={order.status} />
        </div>
        <p className="text-xs font-semibold text-muted">
          {w("orderLabel", { number: order.orderNumber })}
        </p>
      </CardHeader>

      <CardContent className="flex min-h-0 flex-1 flex-col gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="waiter-order-customer" className="text-xs text-muted">
            {t("customer")}
          </Label>
          <Select
            value={order.customerId ?? "none"}
            disabled={!editable || busy}
            onValueChange={(value) => {
              const nextCustomerId = value === "none" ? null : value;
              if (nextCustomerId !== order.customerId) onCustomerChange(nextCustomerId);
            }}
          >
            <SelectTrigger id="waiter-order-customer">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{t("noCustomer")}</SelectItem>
              {customers
                .filter((customer) => customer.active || customer.id === order.customerId)
                .map((customer) => (
                  <SelectItem key={customer.id} value={customer.id}>
                    {customer.name} · <span dir="ltr">{customer.phone}</span>
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto pe-1">
          {order.items.length === 0 ? (
            <div className="flex min-h-24 items-center justify-center rounded-xl border border-dashed border-line bg-surface-2/40 px-4 py-6 text-center text-sm text-muted">
              {t("emptyCart")}
            </div>
          ) : (
            <ul className="flex flex-col gap-2">
              {order.items.map((item) => (
                <li key={item.id} className="rounded-xl border border-line bg-surface-2/40 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-ink">
                        {item.productName}
                        {item.variantName ? (
                          <span className="font-semibold text-muted"> · {item.variantName}</span>
                        ) : null}
                      </p>
                      {item.addons.length > 0 ? (
                        <p className="mt-0.5 text-xs leading-5 text-muted">
                          {item.addons
                            .map(
                              (addon) =>
                                `${addon.addonName}${addon.quantity > 1 ? ` ×${addon.quantity}` : ""}`,
                            )
                            .join(" · ")}
                        </p>
                      ) : null}
                      {item.notes ? (
                        <p className="mt-0.5 text-xs leading-5 text-muted">{item.notes}</p>
                      ) : null}
                    </div>
                    <Money
                      amount={item.lineSubtotalMinor / 100}
                      currency={currency}
                      className="shrink-0 text-sm font-bold text-ink"
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <Button
                        variant="secondary"
                        size="icon"
                        aria-label={t("decreaseQuantity")}
                        disabled={!editable || busy || item.quantity <= 1}
                        onClick={() => onDecrement(item)}
                      >
                        <AppIcon name="minus" />
                      </Button>
                      <span className="w-8 text-center text-sm font-extrabold tabular-nums">
                        {item.quantity}
                      </span>
                      <Button
                        variant="secondary"
                        size="icon"
                        aria-label={t("increaseQuantity")}
                        disabled={!editable || busy || item.quantity >= 999}
                        onClick={() => onIncrement(item)}
                      >
                        <AppIcon name="plus" />
                      </Button>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={t("editItem")}
                        disabled={!editable || busy}
                        onClick={() => onEditItem(item)}
                      >
                        <AppIcon name="pencil" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={t("removeItem")}
                        disabled={!editable || busy}
                        onClick={() => onRemoveItem(item)}
                        className="text-danger hover:bg-danger/10 hover:text-danger"
                      >
                        <AppIcon name="trash-2" />
                      </Button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-3 border-t border-line pt-4">
          <dl className="space-y-1.5 text-sm">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted">{t("subtotal")}</dt>
              <dd>
                <Money amount={order.subtotalMinor / 100} currency={currency} />
              </dd>
            </div>
            {order.discountMinor > 0 ? (
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted">{t("discount")}</dt>
                <dd className="text-success">
                  <Money amount={-order.discountMinor / 100} currency={currency} />
                </dd>
              </div>
            ) : null}
            {order.chargesTotalMinor > 0 ? (
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted">{t("charges")}</dt>
                <dd>
                  <Money amount={order.chargesTotalMinor / 100} currency={currency} />
                </dd>
              </div>
            ) : null}
            {order.taxRateBasisPoints > 0 ? (
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted">
                  {t("taxRate", { rate: basisPointsToPercentInput(order.taxRateBasisPoints) })}
                </dt>
                <dd>
                  <Money amount={order.taxMinor / 100} currency={currency} />
                </dd>
              </div>
            ) : null}
            <div className="flex items-center justify-between gap-2 border-t border-line pt-2 text-base font-extrabold text-ink">
              <dt>{t("total")}</dt>
              <dd>
                <Money amount={order.totalMinor / 100} currency={currency} />
              </dd>
            </div>
          </dl>

          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              disabled={!editable || busy || order.items.length === 0}
              onClick={onHold}
            >
              {w("holdOrder")}
            </Button>
            <Button
              variant="secondary"
              className="text-danger hover:bg-danger/10 hover:text-danger"
              disabled={!editable || busy}
              onClick={onCancel}
            >
              {w("cancelOrder")}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
