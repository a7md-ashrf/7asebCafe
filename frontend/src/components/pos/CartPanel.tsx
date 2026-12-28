"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "use-intl";
import { OrderStatusBadge } from "@/components/orders/OrderBadges";
import { Alert } from "@/components/ui/alert";
import { AppIcon } from "@/components/ui/app-icon";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
import { ORDER_TYPES, type Order, type OrderItem, type OrderType } from "@/lib/orders-api";
import type { DiningTable } from "@/lib/tables-api";

interface CartPanelProps {
  order: Order | null;
  currency: string;
  busy: boolean;
  tables: DiningTable[];
  customers: Customer[];
  onNewOrder: () => void;
  onTypeChange: (orderType: OrderType) => void;
  onTableChange: (tableId: string | null) => void;
  onCustomerChange: (customerId: string | null) => void;
  onNotesSave: (notes: string) => void;
  onIncrement: (item: OrderItem) => void;
  onDecrement: (item: OrderItem) => void;
  onEditItem: (item: OrderItem) => void;
  onRemoveItem: (item: OrderItem) => void;
  onHold: () => void;
  onCancel: () => void;
  onAdjust: () => void;
  onCheckout: () => void;
}

export function CartPanel({
  order,
  currency,
  busy,
  tables,
  customers,
  onNewOrder,
  onTypeChange,
  onTableChange,
  onCustomerChange,
  onNotesSave,
  onIncrement,
  onDecrement,
  onEditItem,
  onRemoveItem,
  onHold,
  onCancel,
  onAdjust,
  onCheckout,
}: CartPanelProps) {
  const t = useTranslations("posPage");
  const labels = useTranslations("orderLabels");
  const [notesDraft, setNotesDraft] = useState(order?.notes ?? "");

  if (!order) {
    return (
      <Card className="flex h-full flex-col lg:max-h-[calc(100vh-13rem)]">
        <CardHeader>
          <CardTitle>{t("currentOrder")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-1 flex-col items-center justify-center gap-3 py-10 text-center">
          <div
            aria-hidden="true"
            className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-soft text-accent-soft-ink"
          >
            <AppIcon name="shopping-cart" className="h-6 w-6" />
          </div>
          <div>
            <p className="text-base font-extrabold text-ink">{t("noOrderTitle")}</p>
            <p className="mt-1 text-sm leading-6 text-muted">{t("noOrderDescription")}</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const netPaid = order.amountPaidMinor - order.amountRefundedMinor;
  const editable = order.status === "open" && netPaid === 0;
  const canCheckout = order.status === "open" && order.items.length > 0;
  const notesDirty = notesDraft.trim() !== order.notes;

  function handleNotesSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!editable || !notesDirty) return;
    onNotesSave(notesDraft.trim());
  }

  return (
    <Card className="flex h-full flex-col lg:max-h-[calc(100vh-13rem)]">
      <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
        <div className="min-w-0">
          <CardTitle>{t("currentOrder")}</CardTitle>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span className="text-sm font-extrabold text-ink">
              {t("orderNumber", { number: order.orderNumber })}
            </span>
            <OrderStatusBadge status={order.status} />
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={onNewOrder} disabled={busy}>
          <AppIcon name="plus" />
          {t("newOrder")}
        </Button>
      </CardHeader>

      <CardContent className="flex min-h-0 flex-1 flex-col gap-4">
        <div className="grid grid-cols-3 gap-1.5" role="group">
          {ORDER_TYPES.map((type) => {
            const active = order.orderType === type;
            return (
              <button
                key={type}
                type="button"
                aria-pressed={active}
                disabled={!editable || busy}
                onClick={() => {
                  if (!active) onTypeChange(type);
                }}
                className={`min-h-11 rounded-xl border px-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                  active
                    ? "border-accent bg-accent-soft text-accent-soft-ink"
                    : "border-line bg-surface text-muted hover:bg-surface-hover hover:text-ink"
                }`}
              >
                {labels(`types.${type}`)}
              </button>
            );
          })}
        </div>

        {order.orderType === "dine_in" ? (
          <div className="space-y-1.5">
            <Label htmlFor="pos-order-table" className="text-xs text-muted">
              {t("table")}
            </Label>
            {tables.length === 0 ? (
              <p className="text-xs text-muted">{t("noTablesAvailable")}</p>
            ) : (
              <Select
                value={order.tableId ?? "none"}
                disabled={!editable || busy}
                onValueChange={(value) => {
                  const nextTableId = value === "none" ? null : value;
                  if (nextTableId !== order.tableId) onTableChange(nextTableId);
                }}
              >
                <SelectTrigger id="pos-order-table">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("noTable")}</SelectItem>
                  {tables
                    .filter((table) => table.active)
                    .map((table) => (
                      <SelectItem key={table.id} value={table.id}>
                        {table.floorName} · {table.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            )}
          </div>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="pos-order-customer" className="text-xs text-muted">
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
            <SelectTrigger id="pos-order-customer">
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

        {netPaid > 0 ? <Alert variant="info">{t("partiallyPaidHint")}</Alert> : null}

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

        {editable ? (
          <form className="space-y-2" onSubmit={handleNotesSubmit}>
            <Label htmlFor="pos-order-notes">{t("orderNotes")}</Label>
            <Input
              id="pos-order-notes"
              maxLength={500}
              value={notesDraft}
              placeholder={t("orderNotesPlaceholder")}
              onChange={(event) => setNotesDraft(event.target.value)}
              disabled={busy}
            />
            {notesDirty ? (
              <div className="flex justify-end">
                <Button type="submit" variant="secondary" size="sm" disabled={busy}>
                  {t("saveNotes")}
                </Button>
              </div>
            ) : null}
          </form>
        ) : order.notes ? (
          <div className="space-y-1">
            <p className="text-xs font-semibold text-muted">{t("orderNotes")}</p>
            <p className="rounded-xl bg-surface-2/60 px-3 py-2 text-sm text-ink">{order.notes}</p>
          </div>
        ) : null}

        <div className="mt-auto space-y-3 border-t border-line pt-4">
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
            {order.amountPaidMinor > 0 ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-muted">{t("paid")}</dt>
                  <dd>
                    <Money amount={order.amountPaidMinor / 100} currency={currency} />
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 font-bold text-ink">
                  <dt>{t("balance")}</dt>
                  <dd>
                    <Money amount={order.balanceMinor / 100} currency={currency} />
                  </dd>
                </div>
              </>
            ) : null}
          </dl>

          <div className="space-y-2">
            <Button
              size="lg"
              className="w-full justify-between"
              disabled={!canCheckout || busy}
              onClick={onCheckout}
            >
              <span>{t("checkoutAction")}</span>
              <Money amount={order.balanceMinor / 100} currency={currency} />
            </Button>
            <div className="grid grid-cols-3 gap-2">
              <Button
                variant="secondary"
                disabled={!editable || busy || order.items.length === 0}
                onClick={onHold}
              >
                {t("holdOrder")}
              </Button>
              <Button variant="secondary" disabled={!editable || busy} onClick={onAdjust}>
                {t("adjustOrder")}
              </Button>
              <Button
                variant="secondary"
                className="text-danger hover:bg-danger/10 hover:text-danger"
                disabled={!editable || busy}
                onClick={onCancel}
              >
                {t("cancelOrder")}
              </Button>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
