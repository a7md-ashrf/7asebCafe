"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "use-intl";
import { Alert } from "@/components/ui/alert";
import { AppIcon } from "@/components/ui/app-icon";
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
import { toast } from "@/components/ui/toaster";
import { minorToAmountInput, parseAmountToMinor } from "@/lib/amount";
import { ordersApi, type Order, type OrderPayment } from "@/lib/orders-api";
import type { PaymentMethod } from "@/lib/payments-api";
import { useOrderErrorMessage } from "@/lib/use-order-error";

interface CheckoutDialogProps {
  order: Order;
  methods: PaymentMethod[];
  currency: string;
  onClose: () => void;
  onOrderUpdated: (order: Order) => void;
  onStartNewOrder: () => void;
}

function methodIcon(kind: PaymentMethod["kind"]): "banknote" | "credit-card" | "wallet" {
  if (kind === "cash") return "banknote";
  if (kind === "card") return "credit-card";
  return "wallet";
}

export function CheckoutDialog({
  order: initialOrder,
  methods,
  currency,
  onClose,
  onOrderUpdated,
  onStartNewOrder,
}: CheckoutDialogProps) {
  const t = useTranslations("posPage");
  const common = useTranslations("common");
  const labels = useTranslations("orderLabels");
  const describeError = useOrderErrorMessage();

  const activeMethods = methods.filter((method) => method.active);
  const [order, setOrder] = useState(initialOrder);
  const [methodId, setMethodId] = useState(() => activeMethods[0]?.id ?? "");
  const [amountText, setAmountText] = useState(() => minorToAmountInput(initialOrder.balanceMinor));
  const [tenderedText, setTenderedText] = useState("");
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedMethod = activeMethods.find((method) => method.id === methodId);
  const isCash = selectedMethod?.kind === "cash";
  const isCompleted = order.status === "completed";

  function updateOrder(updated: Order): void {
    setOrder(updated);
    onOrderUpdated(updated);
  }

  function handleMethodChange(nextId: string): void {
    setMethodId(nextId);
    setError(null);
    setTenderedText("");
  }

  /**
   * Converts the free-text amount fields to validated minor units. For cash,
   * an empty amount with a cash tender pays as much of the balance as possible.
   */
  function parseCashFields(): {
    amountMinor?: number;
    tenderedMinor?: number;
    failure?: string;
  } {
    const amountRaw = amountText.trim();
    const tenderedRaw = tenderedText.trim();
    let amountMinor: number | undefined;
    if (amountRaw !== "") {
      const parsed = parseAmountToMinor(amountRaw);
      if (parsed === null || parsed < 1) {
        return { failure: t("checkout.invalidAmount") };
      }
      amountMinor = parsed;
    }
    let tenderedMinor: number | undefined;
    if (tenderedRaw !== "") {
      const parsed = parseAmountToMinor(tenderedRaw);
      if (parsed === null || parsed < 1) {
        return { failure: t("checkout.invalidAmount") };
      }
      tenderedMinor = parsed;
    }
    if (amountMinor === undefined && tenderedMinor === undefined) {
      return { failure: t("checkout.invalidAmount") };
    }
    if (amountMinor !== undefined && amountMinor > order.balanceMinor) {
      return { failure: t("checkout.amountTooHigh") };
    }
    if (amountMinor !== undefined && tenderedMinor !== undefined && tenderedMinor < amountMinor) {
      return { failure: t("checkout.tenderedTooLow") };
    }
    return { amountMinor, tenderedMinor };
  }

  function parseNonCashFields(): { amountMinor?: number; failure?: string } {
    const amountRaw = amountText.trim();
    const parsed = amountRaw === "" ? null : parseAmountToMinor(amountRaw);
    if (parsed === null || parsed < 1) {
      return { failure: t("checkout.invalidAmount") };
    }
    if (parsed > order.balanceMinor) {
      return { failure: t("checkout.amountTooHigh") };
    }
    return { amountMinor: parsed };
  }

  function computeChangePreview(): number | null {
    if (!isCash) return null;
    const tenderedRaw = tenderedText.trim();
    if (tenderedRaw === "") return null;
    const tendered = parseAmountToMinor(tenderedRaw);
    if (tendered === null || tendered < 1) return null;
    const amountRaw = amountText.trim();
    let applied = Math.min(order.balanceMinor, tendered);
    if (amountRaw !== "") {
      const amount = parseAmountToMinor(amountRaw);
      if (amount === null || amount < 1) return null;
      applied = amount;
    }
    if (applied > order.balanceMinor || tendered < applied) return null;
    return tendered - applied;
  }

  async function handlePaymentSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy || isCompleted) return;
    setError(null);

    if (!selectedMethod) {
      setError(t("checkout.noMethods"));
      return;
    }

    let payload: {
      methodId: string;
      amountMinor?: number;
      tenderedMinor?: number;
      reference?: string;
    } | null = null;
    if (selectedMethod.kind === "cash") {
      const parsed = parseCashFields();
      if (parsed.failure) {
        setError(parsed.failure);
        return;
      }
      payload = {
        methodId: selectedMethod.id,
        ...(parsed.amountMinor !== undefined ? { amountMinor: parsed.amountMinor } : {}),
        ...(parsed.tenderedMinor !== undefined ? { tenderedMinor: parsed.tenderedMinor } : {}),
        ...(reference.trim() ? { reference: reference.trim() } : {}),
      };
    } else {
      const parsed = parseNonCashFields();
      if (parsed.failure) {
        setError(parsed.failure);
        return;
      }
      payload = {
        methodId: selectedMethod.id,
        amountMinor: parsed.amountMinor,
        ...(reference.trim() ? { reference: reference.trim() } : {}),
      };
    }

    setBusy(true);
    try {
      const updated = await ordersApi.recordPayment(order.id, payload);
      updateOrder(updated);
      if (updated.status === "completed") {
        toast.success(t("checkout.completedToast"));
      } else {
        toast.success(t("checkout.paymentRecorded"));
        setAmountText(minorToAmountInput(updated.balanceMinor));
        setTenderedText("");
        setReference("");
      }
    } catch (problem) {
      setError(describeError(problem));
    } finally {
      setBusy(false);
    }
  }

  async function handleCompleteZeroTotal(): Promise<void> {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const updated = await ordersApi.complete(order.id);
      updateOrder(updated);
      toast.success(t("checkout.completedToast"));
    } catch (problem) {
      setError(describeError(problem));
    } finally {
      setBusy(false);
    }
  }

  function handleClose(): void {
    if (!busy) onClose();
  }

  const changePreview = computeChangePreview();
  const paymentRow = (payment: OrderPayment) => (
    <li
      key={payment.id}
      className="flex flex-col gap-1 rounded-xl bg-surface-2/60 px-3 py-2 text-sm sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0">
        <span className="font-semibold text-ink">{payment.methodName}</span>
        {payment.reference ? (
          <span className="text-xs text-muted"> · {payment.reference}</span>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted sm:justify-end">
        <Money
          amount={payment.amountMinor / 100}
          currency={currency}
          className="text-sm font-bold text-ink"
        />
        {payment.changeMinor > 0 ? (
          <span>
            {t("checkout.change")}:{" "}
            <Money amount={payment.changeMinor / 100} currency={currency} className="text-xs" />
          </span>
        ) : null}
      </div>
    </li>
  );

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) handleClose();
      }}
    >
      <DialogContent closeLabel={common("close")} className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("checkout.title")}</DialogTitle>
          <DialogDescription>
            {t("checkout.description", { number: order.orderNumber })}
          </DialogDescription>
        </DialogHeader>

        {isCompleted ? (
          <div className="space-y-4">
            <div className="flex flex-col items-center gap-2 rounded-2xl bg-success/10 px-4 py-6 text-center">
              <AppIcon name="check-circle" className="h-10 w-10 text-success" />
              <p className="text-lg font-extrabold text-ink">{t("checkout.completedTitle")}</p>
              <p className="text-sm text-muted">
                {t("checkout.completedDescription", { number: order.orderNumber })}
              </p>
            </div>

            <dl className="space-y-1.5 rounded-xl border border-line bg-surface-2/40 p-4 text-sm">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted">{t("checkout.total")}</dt>
                <dd className="font-bold text-ink">
                  <Money amount={order.totalMinor / 100} currency={currency} />
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted">{t("checkout.paid")}</dt>
                <dd className="font-bold text-ink">
                  <Money amount={order.amountPaidMinor / 100} currency={currency} />
                </dd>
              </div>
            </dl>

            {order.payments.length > 0 ? (
              <div className="space-y-2">
                <p className="text-sm font-bold text-ink">{t("checkout.paymentsRecorded")}</p>
                <ul className="space-y-1.5">{order.payments.map(paymentRow)}</ul>
              </div>
            ) : null}

            <DialogFooter>
              <Button className="w-full" size="lg" onClick={onStartNewOrder}>
                {t("checkout.startNewOrder")}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-4">
            {error ? <Alert variant="error">{error}</Alert> : null}

            <dl className="space-y-1.5 rounded-xl border border-line bg-surface-2/40 p-4 text-sm">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted">{t("checkout.total")}</dt>
                <dd className="font-semibold text-ink">
                  <Money amount={order.totalMinor / 100} currency={currency} />
                </dd>
              </div>
              {order.amountPaidMinor > 0 ? (
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-muted">{t("checkout.paid")}</dt>
                  <dd className="font-semibold text-ink">
                    <Money amount={order.amountPaidMinor / 100} currency={currency} />
                  </dd>
                </div>
              ) : null}
              <div className="flex items-center justify-between gap-2 border-t border-line pt-2 text-base font-extrabold text-ink">
                <dt>{t("checkout.balance")}</dt>
                <dd>
                  <Money amount={order.balanceMinor / 100} currency={currency} />
                </dd>
              </div>
            </dl>

            {order.payments.length > 0 ? (
              <div className="space-y-2">
                <p className="text-sm font-bold text-ink">{t("checkout.paymentsRecorded")}</p>
                <ul className="space-y-1.5">{order.payments.map(paymentRow)}</ul>
              </div>
            ) : null}

            {order.totalMinor === 0 ? (
              <div className="space-y-4">
                <Alert variant="info">{t("checkout.zeroTotalHint")}</Alert>
                <Button
                  size="lg"
                  className="w-full"
                  disabled={busy}
                  onClick={() => void handleCompleteZeroTotal()}
                >
                  {busy ? t("checkout.completing") : t("checkout.completeOrder")}
                </Button>
              </div>
            ) : activeMethods.length === 0 ? (
              <Alert variant="warning">{t("checkout.noMethods")}</Alert>
            ) : (
              <form className="space-y-4" onSubmit={(event) => void handlePaymentSubmit(event)}>
                <div className="space-y-2">
                  <Label>{t("checkout.method")}</Label>
                  <div className="grid gap-2 sm:grid-cols-2" role="radiogroup">
                    {activeMethods.map((method) => {
                      const selected = method.id === methodId;
                      return (
                        <button
                          key={method.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          disabled={busy}
                          onClick={() => handleMethodChange(method.id)}
                          className={`flex min-h-11 items-center justify-between gap-2 rounded-xl border px-3.5 text-sm font-semibold transition-colors disabled:opacity-60 ${
                            selected
                              ? "border-accent bg-accent-soft text-accent-soft-ink"
                              : "border-line bg-surface text-ink hover:bg-surface-hover"
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <AppIcon name={methodIcon(method.kind)} />
                            {method.name}
                          </span>
                          <span className="text-xs opacity-70">
                            {labels(`paymentKinds.${method.kind}`)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="checkout-amount">{t("checkout.amount")}</Label>
                    <Input
                      id="checkout-amount"
                      dir="ltr"
                      inputMode="decimal"
                      autoComplete="off"
                      value={amountText}
                      disabled={busy}
                      onChange={(event) => {
                        setAmountText(event.target.value);
                        setError(null);
                      }}
                      aria-describedby="checkout-amount-hint"
                    />
                    <p id="checkout-amount-hint" className="text-xs text-muted">
                      {t("checkout.amountHint")}
                    </p>
                  </div>

                  {isCash ? (
                    <div className="space-y-2">
                      <Label htmlFor="checkout-tendered">{t("checkout.tendered")}</Label>
                      <Input
                        id="checkout-tendered"
                        dir="ltr"
                        inputMode="decimal"
                        autoComplete="off"
                        value={tenderedText}
                        disabled={busy}
                        onChange={(event) => {
                          setTenderedText(event.target.value);
                          setError(null);
                        }}
                        aria-describedby="checkout-tendered-hint"
                      />
                      <p id="checkout-tendered-hint" className="text-xs text-muted">
                        {t("checkout.tenderedHint")}
                      </p>
                    </div>
                  ) : null}
                </div>

                {isCash && changePreview !== null ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-success/10 px-4 py-3 text-sm font-bold text-success">
                    <span>{t("checkout.changeDue")}</span>
                    <Money amount={changePreview / 100} currency={currency} />
                  </div>
                ) : null}

                <div className="space-y-2">
                  <Label htmlFor="checkout-reference">{t("checkout.reference")}</Label>
                  <Input
                    id="checkout-reference"
                    maxLength={200}
                    value={reference}
                    disabled={busy}
                    placeholder={t("checkout.referencePlaceholder")}
                    onChange={(event) => setReference(event.target.value)}
                  />
                </div>

                <Button type="submit" size="lg" className="w-full" disabled={busy}>
                  {busy ? t("checkout.processing") : t("checkout.addPayment")}
                </Button>
              </form>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
