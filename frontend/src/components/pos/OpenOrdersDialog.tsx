"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "use-intl";
import { OrderStatusBadge } from "@/components/orders/OrderBadges";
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
import { Money } from "@/components/ui/money";
import { ordersApi, type Order, type OrderSummary } from "@/lib/orders-api";
import { useOrderErrorMessage } from "@/lib/use-order-error";

interface OpenOrdersDialogProps {
  currency: string;
  onClose: () => void;
  onSelect: (order: Order) => void;
}

export function OpenOrdersDialog({ currency, onClose, onSelect }: OpenOrdersDialogProps) {
  const t = useTranslations("posPage");
  const common = useTranslations("common");
  const labels = useTranslations("orderLabels");
  const describeError = useOrderErrorMessage();

  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [openOrders, setOpenOrders] = useState<OrderSummary[]>([]);
  const [heldOrders, setHeldOrders] = useState<OrderSummary[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refreshCounter, setRefreshCounter] = useState(0);
  const requestIdRef = useRef("");

  useEffect(() => {
    let active = true;
    const requestId = `open-orders:${refreshCounter}`;
    requestIdRef.current = requestId;
    Promise.all([ordersApi.list({ status: "open" }), ordersApi.list({ status: "held" })])
      .then(([open, held]) => {
        if (!active || requestIdRef.current !== requestId) return;
        setOpenOrders(open);
        setHeldOrders(held);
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
  }, [refreshCounter, describeError]);

  async function handleSelect(summary: OrderSummary): Promise<void> {
    if (busyId) return;
    setActionError(null);
    setBusyId(summary.id);
    try {
      const order =
        summary.status === "held"
          ? await ordersApi.resume(summary.id)
          : await ordersApi.get(summary.id);
      onSelect(order);
    } catch (problem) {
      setActionError(describeError(problem));
    } finally {
      setBusyId(null);
    }
  }

  const sections = [
    { key: "open", orders: openOrders, actionLabel: t("openOrder") },
    { key: "held", orders: heldOrders, actionLabel: t("resumeOrderAction") },
  ] as const;
  const isEmpty = openOrders.length === 0 && heldOrders.length === 0;

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !busyId) onClose();
      }}
    >
      <DialogContent closeLabel={common("close")} className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("openOrdersTitle")}</DialogTitle>
          <DialogDescription>{t("openOrdersDescription")}</DialogDescription>
        </DialogHeader>

        {actionError ? <Alert variant="error">{actionError}</Alert> : null}

        {state === "loading" ? (
          <p className="py-4 text-sm text-muted">{t("loadingOrders")}</p>
        ) : state === "error" ? (
          <div className="space-y-3">
            <Alert variant="error">{loadError ?? t("loadError")}</Alert>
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
        ) : isEmpty ? (
          <div className="rounded-xl border border-dashed border-line bg-surface-2/40 px-4 py-8 text-center text-sm text-muted">
            {t("noOpenOrders")}
          </div>
        ) : (
          <div className="space-y-4">
            {sections.map((section) =>
              section.orders.length === 0 ? null : (
                <section key={section.key} className="space-y-2">
                  <h3 className="text-sm font-extrabold text-ink">
                    {labels(`statuses.${section.key}`)}
                  </h3>
                  <ul className="space-y-2">
                    {section.orders.map((summary) => (
                      <li
                        key={summary.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-2/40 p-3"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-extrabold text-ink">
                              {t("orderNumber", { number: summary.orderNumber })}
                            </span>
                            <OrderStatusBadge status={summary.status} />
                          </div>
                          <p className="mt-1 text-xs text-muted">
                            {labels(`types.${summary.orderType}`)} ·{" "}
                            {t("itemsCount", { count: summary.itemCount })} ·{" "}
                            <Money
                              amount={summary.totalMinor / 100}
                              currency={currency}
                              className="text-xs font-semibold text-ink"
                            />
                          </p>
                        </div>
                        <Button
                          size="sm"
                          disabled={busyId !== null}
                          onClick={() => void handleSelect(summary)}
                        >
                          {section.actionLabel}
                        </Button>
                      </li>
                    ))}
                  </ul>
                </section>
              ),
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="secondary" onClick={onClose} disabled={busyId !== null}>
            {common("close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
