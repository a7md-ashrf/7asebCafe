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

interface AdjustmentsDialogProps {
  order: Order;
  onClose: () => void;
  onSaved: (order: Order) => void;
}

export function AdjustmentsDialog({ order, onClose, onSaved }: AdjustmentsDialogProps) {
  const t = useTranslations("posPage");
  const common = useTranslations("common");
  const describeError = useOrderErrorMessage();

  const [discountType, setDiscountType] = useState<DiscountType>(() => initialDiscountType(order));
  const [discountValue, setDiscountValue] = useState(() => initialDiscountValue(order));
  const [charges, setCharges] = useState<ChargeRow[]>(() => initialCharges(order));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (saving) return;
    setError(null);

    let discount: Adjustment | null = null;
    if (discountType === "fixed") {
      const amountMinor = parseAmountToMinor(discountValue);
      if (amountMinor === null) {
        setError(t("adjustments.invalidAmount"));
        return;
      }
      discount = { type: "fixed", amountMinor };
    } else if (discountType === "percent") {
      const basisPoints = parsePercentToBasisPoints(discountValue);
      if (basisPoints === null) {
        setError(t("adjustments.invalidPercent"));
        return;
      }
      discount = { type: "percent", basisPoints };
    }

    const parsedCharges: OrderChargeInput[] = [];
    for (const row of charges) {
      const name = row.name.trim();
      if (name.length < 1 || name.length > 80) {
        setError(t("adjustments.missingName"));
        return;
      }
      if (row.type === "fixed") {
        const amountMinor = parseAmountToMinor(row.value);
        if (amountMinor === null) {
          setError(t("adjustments.invalidAmount"));
          return;
        }
        parsedCharges.push({ name, type: "fixed", amountMinor, taxable: row.taxable });
      } else {
        const basisPoints = parsePercentToBasisPoints(row.value);
        if (basisPoints === null) {
          setError(t("adjustments.invalidPercent"));
          return;
        }
        parsedCharges.push({ name, type: "percent", basisPoints, taxable: row.taxable });
      }
    }

    const payload: UpdateOrderInput = { discount, charges: parsedCharges };
    setSaving(true);
    try {
      const updated = await ordersApi.update(order.id, payload);
      onSaved(updated);
      toast.success(t("adjustments.saved"));
      onClose();
    } catch (problem) {
      setError(describeError(problem));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !saving) onClose();
      }}
    >
      <DialogContent closeLabel={common("close")} className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("adjustments.title")}</DialogTitle>
          <DialogDescription>{t("adjustments.description")}</DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)} noValidate>
          {error ? <Alert variant="error">{error}</Alert> : null}

          <section className="space-y-3 rounded-xl border border-line p-3">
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
                    {discountType === "fixed" ? t("adjustments.amount") : t("adjustments.percent")}
                  </Label>
                  <Input
                    id="adjust-discount-value"
                    dir="ltr"
                    inputMode="decimal"
                    autoComplete="off"
                    value={discountValue}
                    disabled={saving}
                    onChange={(event) => {
                      setDiscountValue(event.target.value);
                      setError(null);
                    }}
                  />
                </div>
              ) : null}
            </div>
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-ink">{t("adjustments.charges")}</h3>
              <Button variant="secondary" size="sm" onClick={addCharge} disabled={saving}>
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
                        disabled={saving}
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
                      disabled={saving}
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
                          disabled={saving}
                          onChange={(event) => updateCharge(row.key, { value: event.target.value })}
                        />
                      </div>
                      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-ink">
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-brand-600"
                          checked={row.taxable}
                          disabled={saving}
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
            <Button variant="secondary" onClick={onClose} disabled={saving}>
              {common("cancel")}
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? t("adjustments.saving") : t("adjustments.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
