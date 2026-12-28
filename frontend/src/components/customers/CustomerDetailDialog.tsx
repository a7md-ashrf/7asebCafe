"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "use-intl";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Money } from "@/components/ui/money";
import { toast } from "@/components/ui/toaster";
import { formatDateTime } from "@/lib/amount";
import { customersApi, type CustomerDetail } from "@/lib/customers-api";
import { useOrderErrorMessage } from "@/lib/use-order-error";

interface CustomerDetailDialogProps {
  customerId: string;
  currency: string;
  canManage: boolean;
  onClose: () => void;
  onChanged: () => void;
}

function localizedReason(
  entry: { reason: string },
  formatOrderReward: (number: number) => string,
): string {
  const match = /^Order #(\d+)$/.exec(entry.reason);
  return match ? formatOrderReward(Number(match[1])) : entry.reason;
}

export function CustomerDetailDialog({
  customerId,
  currency,
  canManage,
  onClose,
  onChanged,
}: CustomerDetailDialogProps) {
  const t = useTranslations("customersPage");
  const common = useTranslations("common");
  const locale = useLocale();
  const describeError = useOrderErrorMessage();

  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [detail, setDetail] = useState<CustomerDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshCounter, setRefreshCounter] = useState(0);
  const requestIdRef = useRef("");
  const [pointsInput, setPointsInput] = useState("");
  const [reasonInput, setReasonInput] = useState("");
  const [adjusting, setAdjusting] = useState(false);
  const [adjustError, setAdjustError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const requestId = `customer-detail:${customerId}:${refreshCounter}`;
    requestIdRef.current = requestId;
    customersApi
      .get(customerId)
      .then((loaded) => {
        if (!active || requestIdRef.current !== requestId) return;
        setDetail(loaded);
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
  }, [customerId, refreshCounter, describeError]);

  async function handleAdjust(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!detail || adjusting) return;
    setAdjustError(null);
    const points = Number(pointsInput.trim());
    if (
      pointsInput.trim() === "" ||
      !Number.isInteger(points) ||
      points === 0 ||
      Math.abs(points) > 1_000_000
    ) {
      setAdjustError(t("invalidPoints"));
      return;
    }
    const reason = reasonInput.trim();
    if (reason.length < 1 || reason.length > 200) {
      setAdjustError(t("reasonRequired"));
      return;
    }
    setAdjusting(true);
    try {
      const updated = await customersApi.adjustLoyalty(detail.id, { points, reason });
      setDetail(updated);
      setPointsInput("");
      setReasonInput("");
      toast.success(t("adjustSaved"));
      onChanged();
    } catch (problem) {
      setAdjustError(describeError(problem));
    } finally {
      setAdjusting(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !adjusting) onClose();
      }}
    >
      <DialogContent closeLabel={common("close")} className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{detail ? detail.name : t("loading")}</DialogTitle>
          <DialogDescription>
            {detail ? (
              <span className="flex flex-wrap items-center gap-2">
                <span dir="ltr">{detail.phone}</span>
                {detail.email ? <span>· {detail.email}</span> : null}
              </span>
            ) : (
              t("description")
            )}
          </DialogDescription>
        </DialogHeader>

        {state === "loading" ? (
          <p className="py-4 text-sm text-muted">{t("loading")}</p>
        ) : state === "error" || !detail ? (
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
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={detail.active ? "success" : "neutral"}>
                {detail.active ? t("active") : t("inactive")}
              </Badge>
              <Badge variant="brand">{t("loyaltyBalance", { points: detail.loyaltyPoints })}</Badge>
            </div>

            {detail.notes ? (
              <p className="rounded-xl bg-surface-2/50 px-3 py-2 text-sm text-ink">
                {detail.notes}
              </p>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-line bg-surface-2/40 p-3">
                <p className="text-xs text-muted">{t("columns.orders")}</p>
                <p className="mt-1 text-lg font-black text-ink">
                  {t("ordersCount", { count: detail.completedOrdersCount })}
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface-2/40 p-3">
                <p className="text-xs text-muted">{t("totalSpent")}</p>
                <p className="mt-1 text-lg font-black text-ink">
                  <Money
                    amount={detail.totalSpentMinor / 100}
                    currency={currency}
                    className="text-lg"
                  />
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface-2/40 p-3">
                <p className="text-xs text-muted">{t("lastOrder")}</p>
                <p className="mt-1 text-sm font-bold text-ink">
                  {detail.lastOrderAt ? formatDateTime(detail.lastOrderAt, locale) : "—"}
                </p>
              </div>
            </div>

            <section className="space-y-3">
              <div>
                <h3 className="text-sm font-extrabold text-ink">{t("loyaltyTitle")}</h3>
                <p className="mt-1 text-xs text-muted">{t("loyaltyRule")}</p>
              </div>

              <div className="rounded-xl border border-line bg-surface-2/40 p-4">
                <p className="text-2xl font-black text-ink">
                  {t("loyaltyBalance", { points: detail.loyaltyPoints })}
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wide text-muted">
                  {t("loyaltyHistory")}
                </h4>
                {detail.loyaltyEntries.length === 0 ? (
                  <EmptyState title={t("loyaltyEmpty")} className="px-4 py-6" />
                ) : (
                  <ul className="max-h-56 space-y-2 overflow-y-auto pe-1">
                    {detail.loyaltyEntries.map((entry) => (
                      <li
                        key={entry.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3 py-2 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-ink">
                            {localizedReason(entry, (number) => t("orderReward", { number }))}
                          </p>
                          <p className="text-xs text-muted">
                            {formatDateTime(entry.createdAt, locale)}
                          </p>
                        </div>
                        <span
                          dir="ltr"
                          className={`shrink-0 font-extrabold tabular-nums ${
                            entry.points > 0 ? "text-success" : "text-danger"
                          }`}
                        >
                          {entry.points > 0 ? `+${entry.points}` : entry.points}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            {canManage ? (
              <form
                className="space-y-3 rounded-xl border border-line p-4"
                onSubmit={(event) => void handleAdjust(event)}
                noValidate
              >
                <h3 className="text-sm font-extrabold text-ink">{t("adjustPoints")}</h3>
                {adjustError ? <Alert variant="error">{adjustError}</Alert> : null}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="loyalty-points">{t("pointsLabel")}</Label>
                    <Input
                      id="loyalty-points"
                      dir="ltr"
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder={t("pointsPlaceholder")}
                      value={pointsInput}
                      disabled={adjusting}
                      onChange={(event) => setPointsInput(event.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="loyalty-reason">{t("reasonLabel")}</Label>
                    <Input
                      id="loyalty-reason"
                      maxLength={200}
                      placeholder={t("reasonPlaceholder")}
                      value={reasonInput}
                      disabled={adjusting}
                      onChange={(event) => setReasonInput(event.target.value)}
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button type="submit" disabled={adjusting}>
                    {adjusting ? t("adjusting") : t("adjustSubmit")}
                  </Button>
                </div>
              </form>
            ) : null}
          </div>
        )}

        <DialogFooter>
          <Button variant="secondary" onClick={onClose} disabled={adjusting}>
            {common("close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
