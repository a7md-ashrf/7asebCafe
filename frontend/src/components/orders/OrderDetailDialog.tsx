"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "use-intl";
import {
  KitchenStatusBadge,
  OrderStatusBadge,
  PaymentStatusBadge,
} from "@/components/orders/OrderBadges";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { toast } from "@/components/ui/toaster";
import {
  basisPointsToPercentInput,
  formatDateTime,
  minorToAmountInput,
  parseAmountToMinor,
} from "@/lib/amount";
import { ordersApi, type Order } from "@/lib/orders-api";
import { paymentMethodsApi, type PaymentMethod } from "@/lib/payments-api";
import { useOrderErrorMessage } from "@/lib/use-order-error";

interface OrderDetailDialogProps {
  orderId: string;
  currency: string;
  canManage: boolean;
  onClose: () => void;
  onChanged: () => void;
}

type ActionName = "hold" | "resume" | "complete";

export function OrderDetailDialog({
  orderId,
  currency,
  canManage,
  onClose,
  onChanged,
}: OrderDetailDialogProps) {
  const t = useTranslations("ordersPage");
  const d = useTranslations("ordersPage.detail");
  const common = useTranslations("common");
  const labels = useTranslations("orderLabels");
  const locale = useLocale();
  const describeError = useOrderErrorMessage();

  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [order, setOrder] = useState<Order | null>(null);
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshCounter, setRefreshCounter] = useState(0);
  const requestIdRef = useRef("");
  const [busyAction, setBusyAction] = useState<ActionName | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const [refundOpen, setRefundOpen] = useState(false);
  const [refundMethodId, setRefundMethodId] = useState("");
  const [refundAmount, setRefundAmount] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [refundBusy, setRefundBusy] = useState(false);
  const [refundError, setRefundError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const requestId = `${orderId}:${refreshCounter}`;
    requestIdRef.current = requestId;
    Promise.all([ordersApi.get(orderId), paymentMethodsApi.list()])
      .then(([loadedOrder, loadedMethods]) => {
        if (!active || requestIdRef.current !== requestId) return;
        setOrder(loadedOrder);
        setMethods(loadedMethods);
        setState("ready");
      })
      .catch((problem: unknown) => {
        if (!active || requestIdRef.current !== requestId) return;
        setLoadError(describeError(problem));
        setState("error");
      });
    return () => {
      active = false;
    };
  }, [orderId, refreshCounter, describeError]);

  const activeMethods = methods.filter((method) => method.active);
  const netPaid = order ? order.amountPaidMinor - order.amountRefundedMinor : 0;

  async function runAction(action: ActionName): Promise<void> {
    if (!order || busyAction) return;
    setBusyAction(action);
    setActionError(null);
    try {
      const updated =
        action === "hold"
          ? await ordersApi.hold(order.id)
          : action === "resume"
            ? await ordersApi.resume(order.id)
            : await ordersApi.complete(order.id);
      setOrder(updated);
      onChanged();
      toast.success(
        action === "hold"
          ? d("heldSuccess")
          : action === "resume"
            ? d("resumedSuccess")
            : d("completedSuccess"),
      );
    } catch (problem) {
      setActionError(describeError(problem));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCancelSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!order || cancelBusy) return;
    setCancelError(null);
    setCancelBusy(true);
    try {
      const updated = await ordersApi.cancel(order.id, cancelReason.trim() || undefined);
      setOrder(updated);
      onChanged();
      toast.success(d("cancelledSuccess"));
      setCancelOpen(false);
      setCancelReason("");
    } catch (problem) {
      setCancelError(describeError(problem));
    } finally {
      setCancelBusy(false);
    }
  }

  function openRefundDialog(): void {
    if (!order) return;
    setRefundMethodId(activeMethods[0]?.id ?? "");
    setRefundAmount(minorToAmountInput(Math.max(netPaid, 0)));
    setRefundReason("");
    setRefundError(null);
    setRefundOpen(true);
  }

  async function handleRefundSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!order || refundBusy) return;
    setRefundError(null);
    if (!refundMethodId) {
      setRefundError(d("noRefundMethods"));
      return;
    }
    const amountMinor = parseAmountToMinor(refundAmount);
    if (amountMinor === null || amountMinor < 1) {
      setRefundError(d("refundInvalidAmount"));
      return;
    }
    if (amountMinor > netPaid) {
      setRefundError(d("refundTooHigh"));
      return;
    }
    setRefundBusy(true);
    try {
      const updated = await ordersApi.refund(order.id, {
        methodId: refundMethodId,
        amountMinor,
        ...(refundReason.trim() ? { reason: refundReason.trim() } : {}),
      });
      setOrder(updated);
      onChanged();
      toast.success(d("refundSuccess"));
      setRefundOpen(false);
    } catch (problem) {
      setRefundError(describeError(problem));
    } finally {
      setRefundBusy(false);
    }
  }

  const detailBody =
    state === "loading" ? (
      <p className="py-4 text-sm text-muted">{d("loading")}</p>
    ) : state === "error" || !order ? (
      <div className="space-y-3">
        <Alert variant="error">{loadError ?? d("loadError")}</Alert>
        <Button
          variant="secondary"
          onClick={() => {
            setState("loading");
            setLoadError(null);
            setRefreshCounter((value) => value + 1);
          }}
        >
          {t("retry")}
        </Button>
      </div>
    ) : (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <OrderStatusBadge status={order.status} />
          <PaymentStatusBadge status={order.paymentStatus} />
          <span className="text-sm font-semibold text-muted">
            {labels(`types.${order.orderType}`)}
          </span>
          {order.tableName ? (
            <span className="text-sm font-semibold text-muted">
              · {d("table")}: {order.tableName}
            </span>
          ) : null}
          {order.customerName ? (
            <span className="text-sm font-semibold text-muted">
              · {d("customer")}: {order.customerName}
            </span>
          ) : null}
          {order.couponCode ? (
            <span className="text-sm font-semibold text-muted">
              · {d("coupon")}: {order.couponCode}
            </span>
          ) : null}
          <span className="text-xs text-muted">{formatDateTime(order.createdAt, locale)}</span>
        </div>

        {actionError ? <Alert variant="error">{actionError}</Alert> : null}

        {canManage ? (
          <div className="space-y-2">
            {order.status === "open" && netPaid > 0 ? (
              <Alert variant="info">{d("refundBeforeCancel")}</Alert>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {order.status === "open" && netPaid === 0 ? (
                <Button
                  variant="secondary"
                  disabled={busyAction !== null}
                  onClick={() => void runAction("hold")}
                >
                  {d("hold")}
                </Button>
              ) : null}
              {order.status === "held" ? (
                <Button
                  variant="secondary"
                  disabled={busyAction !== null}
                  onClick={() => void runAction("resume")}
                >
                  {d("resume")}
                </Button>
              ) : null}
              {(order.status === "open" || order.status === "held") && netPaid === 0 ? (
                <Button
                  variant="secondary"
                  className="text-danger hover:bg-danger/10 hover:text-danger"
                  disabled={busyAction !== null}
                  onClick={() => {
                    setCancelError(null);
                    setCancelOpen(true);
                  }}
                >
                  {d("cancel")}
                </Button>
              ) : null}
              {order.status === "open" && netPaid === 0 && order.totalMinor === 0 ? (
                <Button disabled={busyAction !== null} onClick={() => void runAction("complete")}>
                  {d("complete")}
                </Button>
              ) : null}
              {(order.status === "open" || order.status === "completed") && netPaid > 0 ? (
                <Button variant="outline" disabled={busyAction !== null} onClick={openRefundDialog}>
                  {d("refund")}
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}

        <section className="space-y-2">
          <h3 className="text-sm font-extrabold text-ink">{d("items")}</h3>
          {order.items.length === 0 ? (
            <p className="text-sm text-muted">{d("noItems")}</p>
          ) : (
            <ul className="space-y-2">
              {order.items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-line bg-surface-2/40 p-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-ink">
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
                  <div className="shrink-0 text-end">
                    <Money
                      amount={item.lineSubtotalMinor / 100}
                      currency={currency}
                      className="text-sm font-bold text-ink"
                    />
                    <p className="text-xs text-muted">
                      {item.quantity} ×{" "}
                      <Money
                        amount={item.unitPriceMinor / 100}
                        currency={currency}
                        className="text-xs"
                      />
                    </p>
                    <KitchenStatusBadge status={item.kitchenStatus} className="mt-1" />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {order.notes ? (
          <section className="space-y-1">
            <h3 className="text-sm font-extrabold text-ink">{d("notes")}</h3>
            <p className="rounded-xl bg-surface-2/50 px-3 py-2 text-sm text-ink">{order.notes}</p>
          </section>
        ) : null}

        <section className="space-y-2">
          <h3 className="text-sm font-extrabold text-ink">{d("totals")}</h3>
          <dl className="space-y-1.5 rounded-xl border border-line bg-surface-2/40 p-4 text-sm">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted">{d("subtotal")}</dt>
              <dd>
                <Money amount={order.subtotalMinor / 100} currency={currency} />
              </dd>
            </div>
            {order.discountMinor > 0 ? (
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted">{d("discount")}</dt>
                <dd className="text-success">
                  <Money amount={-order.discountMinor / 100} currency={currency} />
                </dd>
              </div>
            ) : null}
            {order.chargesTotalMinor > 0 ? (
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted">{d("charges")}</dt>
                <dd>
                  <Money amount={order.chargesTotalMinor / 100} currency={currency} />
                </dd>
              </div>
            ) : null}
            {order.taxRateBasisPoints > 0 ? (
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted">
                  {d("tax")} ({basisPointsToPercentInput(order.taxRateBasisPoints)}%)
                </dt>
                <dd>
                  <Money amount={order.taxMinor / 100} currency={currency} />
                </dd>
              </div>
            ) : null}
            <div className="flex items-center justify-between gap-2 border-t border-line pt-2 text-base font-extrabold text-ink">
              <dt>{d("total")}</dt>
              <dd>
                <Money amount={order.totalMinor / 100} currency={currency} />
              </dd>
            </div>
            {order.amountPaidMinor > 0 ? (
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted">{d("paid")}</dt>
                <dd>
                  <Money amount={order.amountPaidMinor / 100} currency={currency} />
                </dd>
              </div>
            ) : null}
            {order.amountRefundedMinor > 0 ? (
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted">{d("refunded")}</dt>
                <dd className="text-danger">
                  <Money amount={-order.amountRefundedMinor / 100} currency={currency} />
                </dd>
              </div>
            ) : null}
            {order.balanceMinor > 0 && order.amountPaidMinor > 0 ? (
              <div className="flex items-center justify-between gap-2 font-bold text-ink">
                <dt>{d("balance")}</dt>
                <dd>
                  <Money amount={order.balanceMinor / 100} currency={currency} />
                </dd>
              </div>
            ) : null}
          </dl>
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-extrabold text-ink">{d("payments")}</h3>
          {order.payments.length === 0 ? (
            <p className="text-sm text-muted">{d("noPayments")}</p>
          ) : (
            <ul className="space-y-2">
              {order.payments.map((payment) => (
                <li
                  key={payment.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/40 px-3 py-2 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">
                      {payment.methodName}
                      <span className="ms-2 text-xs font-normal text-muted">
                        {labels(`paymentKinds.${payment.methodKind}`)}
                      </span>
                    </p>
                    <p className="text-xs text-muted">
                      {formatDateTime(payment.createdAt, locale)}
                      {payment.reference ? ` · ${payment.reference}` : ""}
                    </p>
                  </div>
                  <div className="text-end">
                    <Money
                      amount={payment.amountMinor / 100}
                      currency={currency}
                      className="font-bold text-ink"
                    />
                    {payment.changeMinor > 0 ? (
                      <p className="text-xs text-muted">
                        {d("change")}:{" "}
                        <Money
                          amount={payment.changeMinor / 100}
                          currency={currency}
                          className="text-xs"
                        />
                      </p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-extrabold text-ink">{d("refunds")}</h3>
          {order.refunds.length === 0 ? (
            <p className="text-sm text-muted">{d("noRefunds")}</p>
          ) : (
            <ul className="space-y-2">
              {order.refunds.map((refund) => (
                <li
                  key={refund.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/40 px-3 py-2 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">{refund.methodName}</p>
                    <p className="text-xs text-muted">
                      {formatDateTime(refund.createdAt, locale)}
                      {refund.reason ? ` · ${refund.reason}` : ""}
                    </p>
                  </div>
                  <Money
                    amount={-refund.amountMinor / 100}
                    currency={currency}
                    className="font-bold text-danger"
                  />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-extrabold text-ink">{d("history")}</h3>
          <ol className="space-y-2">
            {order.statusHistory.map((event) => (
              <li
                key={event.id}
                className="flex items-start justify-between gap-3 rounded-xl bg-surface-2/40 px-3 py-2 text-sm"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {event.fromStatus ? (
                      <>
                        <OrderStatusBadge status={event.fromStatus} />
                        <span aria-hidden="true" className="text-muted">
                          →
                        </span>
                      </>
                    ) : null}
                    <OrderStatusBadge status={event.toStatus} />
                  </div>
                  {!event.fromStatus ? (
                    <p className="mt-1 text-xs text-muted">{d("createdEvent")}</p>
                  ) : null}
                  {event.note ? <p className="mt-1 text-xs text-muted">{event.note}</p> : null}
                </div>
                <span className="shrink-0 text-xs text-muted">
                  {formatDateTime(event.changedAt, locale)}
                </span>
              </li>
            ))}
          </ol>
        </section>

        <DialogFooter>
          <Button variant="secondary" onClick={onClose} disabled={busyAction !== null}>
            {common("close")}
          </Button>
        </DialogFooter>
      </div>
    );

  return (
    <>
      <Dialog
        open
        onOpenChange={(next) => {
          if (!next && busyAction === null && !cancelBusy && !refundBusy) onClose();
        }}
      >
        <DialogContent closeLabel={common("close")} className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {order ? d("title", { number: order.orderNumber }) : d("loading")}
            </DialogTitle>
            <DialogDescription>{d("description")}</DialogDescription>
          </DialogHeader>
          {detailBody}
        </DialogContent>
      </Dialog>

      <Dialog
        open={cancelOpen}
        onOpenChange={(next) => {
          if (!next && !cancelBusy) {
            setCancelOpen(false);
            setCancelError(null);
          }
        }}
      >
        <DialogContent closeLabel={common("close")}>
          <DialogHeader>
            <DialogTitle>{d("cancelDialogTitle")}</DialogTitle>
            <DialogDescription>{d("cancelDialogDescription")}</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(event) => void handleCancelSubmit(event)}>
            {cancelError ? <Alert variant="error">{cancelError}</Alert> : null}
            <div className="space-y-2">
              <Label htmlFor="order-cancel-reason">{d("cancelReason")}</Label>
              <Input
                id="order-cancel-reason"
                maxLength={200}
                value={cancelReason}
                disabled={cancelBusy}
                onChange={(event) => setCancelReason(event.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                variant="secondary"
                disabled={cancelBusy}
                onClick={() => {
                  setCancelOpen(false);
                  setCancelError(null);
                }}
              >
                {d("keepOrder")}
              </Button>
              <Button type="submit" variant="danger" disabled={cancelBusy}>
                {d("confirmCancel")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={refundOpen}
        onOpenChange={(next) => {
          if (!next && !refundBusy) {
            setRefundOpen(false);
            setRefundError(null);
          }
        }}
      >
        <DialogContent closeLabel={common("close")}>
          <DialogHeader>
            <DialogTitle>{d("refundDialogTitle")}</DialogTitle>
            <DialogDescription>{d("refundDialogDescription")}</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(event) => void handleRefundSubmit(event)}>
            {refundError ? <Alert variant="error">{refundError}</Alert> : null}
            <div className="space-y-2">
              <Label htmlFor="refund-method">{d("refundMethod")}</Label>
              {activeMethods.length === 0 ? (
                <Alert variant="warning">{d("noRefundMethods")}</Alert>
              ) : (
                <Select value={refundMethodId} onValueChange={setRefundMethodId}>
                  <SelectTrigger id="refund-method">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {activeMethods.map((method) => (
                      <SelectItem key={method.id} value={method.id}>
                        {method.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="refund-amount">{d("refundAmount")}</Label>
              <Input
                id="refund-amount"
                dir="ltr"
                inputMode="decimal"
                autoComplete="off"
                value={refundAmount}
                disabled={refundBusy}
                onChange={(event) => setRefundAmount(event.target.value)}
              />
              <p className="text-xs text-muted">{d("refundAmountHint")}</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="refund-reason">{d("refundReason")}</Label>
              <Input
                id="refund-reason"
                maxLength={300}
                value={refundReason}
                disabled={refundBusy}
                onChange={(event) => setRefundReason(event.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                variant="secondary"
                disabled={refundBusy}
                onClick={() => {
                  setRefundOpen(false);
                  setRefundError(null);
                }}
              >
                {common("cancel")}
              </Button>
              <Button type="submit" disabled={refundBusy || activeMethods.length === 0}>
                {refundBusy ? d("refunding") : d("refundSubmit")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
