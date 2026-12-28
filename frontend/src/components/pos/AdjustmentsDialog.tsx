"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "use-intl";
import { Alert } from "@/components/ui/alert";
import { AppIcon } from "@/components/ui/app-icon";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  minorToAmountInput,
  parseAmountToMinor,
  parsePercentToBasisPoints,
} from "@/lib/amount";
import {
  ordersApi,
  type Adjustment,
  type Order,
  type OrderChargeInput,
  type UpdateOrderInput,
} from "@/lib/orders-api";
import { useOrderErrorMessage } from "@/lib/use-order-error";

type DiscountType = "none" | "fixed" | "percent";
type ChargeType = "fixed" | "percent";

interface ChargeRow {
  key: string;
  name: string;
  type: ChargeType;
  value: string;
  taxable: boolean;
}

let rowCounter = 0;
function newChargeKey(): string {
  rowCounter += 1;
  return `charge-${Date.now().toString(36)}-${rowCounter}`;
}

function initialDiscountType(order: Order): DiscountType {
  return order.discount?.type ?? "none";
}

function initialDiscountValue(order: Order): string {
  if (!order.discount) return "";
  return order.discount.type === "fixed"
    ? minorToAmountInput(order.discount.amountMinor)
    : basisPointsToPercentInput(order.discount.basisPoints);
}

function initialCharges(order: Order): ChargeRow[] {
  return order.charges.map((charge) => ({
    key: charge.id,
    name: charge.name,
    type: charge.adjustment.type,
    value:
      charge.adjustment.type === "fixed"
        ? minorToAmountInput(charge.adjustment.amountMinor)
        : basisPointsToPercentInput(charge.adjustment.basisPoints),
    taxable: charge.taxable,
  }));
}

function parseDiscount(
  type: DiscountType,
  rawValue: string,
): { adjustment: Adjustment | null; invalid: "amount" | "percent" | null } {
  if (type === "none") return { adjustment: null, invalid: null };
  if (type === "fixed") {
    const amountMinor = parseAmountToMinor(rawValue);
    if (amountMinor === null) return { adjustment: null, invalid: "amount" };
    return { adjustment: { type: "fixed", amountMinor }, invalid: null };
  }
  const basisPoints = parsePercentToBasisPoints(rawValue);
  if (basisPoints === null) return { adjustment: null, invalid: "percent" };
  return { adjustment: { type: "percent", basisPoints }, invalid: null };
}

function parseCharges(rows: readonly ChargeRow[]): {
  charges: OrderChargeInput[];
  invalid: "name" | "amount" | "percent" | null;
} {
  const parsed: OrderChargeInput[] = [];
  for (const row of rows) {
    const name = row.name.trim();
    if (name.length < 1 || name.length > 80) return { charges: [], invalid: "name" };
    if (row.type === "fixed") {
      const amountMinor = parseAmountToMinor(row.value);
      if (amountMinor === null) return { charges: [], invalid: "amount" };
      parsed.push({ name, type: "fixed", amountMinor, taxable: row.taxable });
    } else {
      const basisPoints = parsePercentToBasisPoints(row.value);
      if (basisPoints === null) return { charges: [], invalid: "percent" };
      parsed.push({ name, type: "percent", basisPoints, taxable: row.taxable });
    }
  }
  return { charges: parsed, invalid: null };
}

interface AdjustmentsDialogProps {
  order: Order;
  onClose: () => void;
  onSaved: (order: Order) => void;
}

export function AdjustmentsDialog({ order, onClose, onSaved }: AdjustmentsDialogProps) {
  const t = useTranslations("posPage");
  const common = useTranslations("common");
  const describeError = useOrderErrorMessage();

  const [currentOrder, setCurrentOrder] = useState(order);
  const [discountType, setDiscountType] = useState<DiscountType>(() => initialDiscountType(order));
  const [discountValue, setDiscountValue] = useState(() => initialDiscountValue(order));
  const [charges, setCharges] = useState<ChargeRow[]>(() => initialCharges(order));
  const [couponCode, setCouponCode] = useState("");
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = saving || couponBusy;

  function updateCharge(key: string, patch: Partial<ChargeRow>): void {
    setError(null);
    setCharges((previous) => previous.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function removeCharge(key: string): void {
    setError(null);
    setCharges((previous) => previous.filter((row) => row.key !== key));
  }

  function addCharge(): void {
    setError(null);
    setCharges((previous) => [
      ...previous,
      { key: newChargeKey(), name: "", type: "fixed", value: "", taxable: true },
    ]);
  }

  async function handleApplyCoupon(): Promise<void> {
    if (busy) return;
    const code = couponCode.trim();
    if (!code) {
      setCouponError(t("adjustments.couponCodeRequired"));
      return;
    }
    setCouponBusy(true);
    setCouponError(null);
    try {
      const updated = await ordersApi.applyCoupon(currentOrder.id, code);
      setCurrentOrder(updated);
      setDiscountType("none");
      setDiscountValue("");
      setCouponCode("");
      onSaved(updated);
      toast.success(t("adjustments.couponApplied"));
    } catch (problem) {
      setCouponError(describeError(problem));
    } finally {
      setCouponBusy(false);
    }
  }

  async function handleRemoveCoupon(): Promise<void> {
    if (busy) return;
    setCouponBusy(true);
    setCouponError(null);
    try {
      const updated = await ordersApi.removeCoupon(currentOrder.id);
      setCurrentOrder(updated);
      setDiscountType("none");
      setDiscountValue("");
      onSaved(updated);
      toast.success(t("adjustments.couponRemoved"));
    } catch (problem) {
      setCouponError(describeError(problem));
    } finally {
      setCouponBusy(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    setError(null);

    let discount: Adjustment | null = null;
    if (!currentOrder.couponCode) {
      const parsedDiscount = parseDiscount(discountType, discountValue);
      if (parsedDiscount.invalid === "amount") {
        setError(t("adjustments.invalidAmount"));
        return;
      }
      if (parsedDiscount.invalid === "percent") {
        setError(t("adjustments.invalidPercent"));
        return;
      }
      discount = parsedDiscount.adjustment;
    }

    const parsedCharges = parseCharges(charges);
    if (parsedCharges.invalid === "name") {
      setError(t("adjustments.missingName"));
      return;
    }
    if (parsedCharges.invalid === "amount") {
      setError(t("adjustments.invalidAmount"));
      return;
    }
    if (parsedCharges.invalid === "percent") {
      setError(t("adjustments.invalidPercent"));
      return;
    }

    const payload: UpdateOrderInput = { charges: parsedCharges.charges };
    if (!currentOrder.couponCode) payload.discount = discount;

    setSaving(true);
    try {
      const updated = await ordersApi.update(currentOrder.id, payload);
      onSaved(updated);
      toast.success(t("adjustments.saved"));
      onClose();
    } catch (problem) {
      setError(describeError(problem));
    } finally {
      setSaving(false);
    }
  }

  const hasCoupon = currentOrder.couponCode !== null;

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
    >
      <DialogContent closeLabel={common("close")} className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("adjustments.title")}</DialogTitle>
          <DialogDescription>{t("adjustments.description")}</DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)} noValidate>
          {error ? <Alert variant="error">{error}</Alert> : null}

          <section className="space-y-3 rounded-xl border border-line bg-surface-2/40 p-3">
            {hasCoupon ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-muted">
                    {t("adjustments.coupon")}
                  </span>
                  <Badge variant="brand">{currentOrder.couponCode}</Badge>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleRemoveCoupon()}
                >
                  {t("adjustments.removeCoupon")}
                </Button>
              </div>
            ) : (
              <>
                <Label htmlFor="adjust-coupon-code">{t("adjustments.couponCode")}</Label>
                <div className="flex flex-wrap gap-2">
                  <Input
                    id="adjust-coupon-code"
                    dir="ltr"
                    autoComplete="off"
                    maxLength={32}
                    value={couponCode}
                    disabled={busy}
                    className="min-w-40 flex-1"
                    onChange={(event) => {
                      setCouponCode(event.target.value);
                      setCouponError(null);
                    }}
                  />
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void handleApplyCoupon()}
                  >
                    {t("adjustments.applyCoupon")}
                  </Button>
                </div>
              </>
            )}
            {couponError ? <Alert variant="error">{couponError}</Alert> : null}
          </section>

          <section className="space-y-3 rounded-xl border border-line p-3">
            {hasCoupon ? (
              <p className="text-sm leading-6 text-muted">
                {t("adjustments.couponDiscountLocked")}
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="adjust-discount-type">{t("adjustments.discountType")}</Label>
                  <Select
                    value={discountType}
                    onValueChange={(value) => {
                      setDiscountType(value as DiscountType);
                      setError(null);
                    }}
                  >
                    <SelectTrigger id="adjust-discount-type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">{t("adjustments.types.none")}</SelectItem>
                      <SelectItem value="fixed">{t("adjustments.types.fixed")}</SelectItem>
                      <SelectItem value="percent">{t("adjustments.types.percent")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {discountType !== "none" ? (
                  <div className="space-y-2">
                    <Label htmlFor="adjust-discount-value">
                      {discountType === "fixed"
                        ? t("adjustments.amount")
                        : t("adjustments.percent")}
                    </Label>
                    <Input
                      id="adjust-discount-value"
                      dir="ltr"
                      inputMode="decimal"
                      autoComplete="off"
                      value={discountValue}
                      disabled={busy}
                      onChange={(event) => {
                        setDiscountValue(event.target.value);
                        setError(null);
                      }}
                    />
                  </div>
                ) : null}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-ink">{t("adjustments.charges")}</h3>
              <Button variant="secondary" size="sm" onClick={addCharge} disabled={busy}>
                <AppIcon name="plus" />
                {t("adjustments.addCharge")}
              </Button>
            </div>

            {charges.length === 0 ? (
              <p className="text-sm text-muted">{t("adjustments.noCharges")}</p>
            ) : (
              <div className="space-y-2">
                {charges.map((row) => (
                  <div
                    key={row.key}
                    className="space-y-2 rounded-xl border border-line bg-surface-2/40 p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor={`charge-name-${row.key}`} className="text-xs text-muted">
                        {t("adjustments.chargeName")}
                      </Label>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={t("adjustments.removeCharge")}
                        disabled={busy}
                        onClick={() => removeCharge(row.key)}
                        className="text-danger hover:bg-danger/10 hover:text-danger"
                      >
                        <AppIcon name="trash-2" />
                      </Button>
                    </div>
                    <Input
                      id={`charge-name-${row.key}`}
                      maxLength={80}
                      value={row.name}
                      disabled={busy}
                      placeholder={t("adjustments.chargeNamePlaceholder")}
                      onChange={(event) => updateCharge(row.key, { name: event.target.value })}
                    />
                    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
                      <div className="space-y-1.5">
                        <Label htmlFor={`charge-type-${row.key}`} className="text-xs text-muted">
                          {t("adjustments.chargeType")}
                        </Label>
                        <Select
                          value={row.type}
                          onValueChange={(value) =>
                            updateCharge(row.key, { type: value as ChargeType })
                          }
                        >
                          <SelectTrigger id={`charge-type-${row.key}`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="fixed">{t("adjustments.types.fixed")}</SelectItem>
                            <SelectItem value="percent">
                              {t("adjustments.types.percent")}
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor={`charge-value-${row.key}`} className="text-xs text-muted">
                          {t("adjustments.chargeValue")}
                        </Label>
                        <Input
                          id={`charge-value-${row.key}`}
                          dir="ltr"
                          inputMode="decimal"
                          autoComplete="off"
                          value={row.value}
                          disabled={busy}
                          onChange={(event) => updateCharge(row.key, { value: event.target.value })}
                        />
                      </div>
                      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-ink">
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-brand-600"
                          checked={row.taxable}
                          disabled={busy}
                          onChange={(event) =>
                            updateCharge(row.key, { taxable: event.target.checked })
                          }
                        />
                        {t("adjustments.taxable")}
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <DialogFooter>
            <Button variant="secondary" onClick={onClose} disabled={busy}>
              {common("cancel")}
            </Button>
            <Button type="submit" disabled={busy}>
              {saving ? t("adjustments.saving") : t("adjustments.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
