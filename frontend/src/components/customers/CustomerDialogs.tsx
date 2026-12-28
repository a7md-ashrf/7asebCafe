"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "use-intl";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  basisPointsToPercentInput,
  minorToAmountInput,
  parseAmountToMinor,
  parsePercentToBasisPoints,
} from "@/lib/amount";
import type { Customer } from "@/lib/customers-api";
import type { Coupon, CouponInput } from "@/lib/coupons-api";

export interface CustomerFormValues {
  name: string;
  phone: string;
  email: string;
  notes: string;
  active: boolean;
}

function normalizedPhone(raw: string): string | null {
  const compact = raw.trim().replace(/[\s().-]/g, "");
  return /^\+?\d{3,20}$/.test(compact) ? compact : null;
}

interface CustomerDialogProps {
  customer: Customer | null;
  onClose: () => void;
  onSubmit: (values: CustomerFormValues) => Promise<string | null>;
}

export function CustomerDialog({ customer, onClose, onSubmit }: CustomerDialogProps) {
  const t = useTranslations("customersPage");
  const common = useTranslations("common");
  const [name, setName] = useState(customer?.name ?? "");
  const [phone, setPhone] = useState(customer?.phone ?? "");
  const [email, setEmail] = useState(customer?.email ?? "");
  const [notes, setNotes] = useState(customer?.notes ?? "");
  const [active, setActive] = useState(customer?.active ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (saving) return;
    setError(null);
    const trimmedName = name.trim();
    if (trimmedName.length < 1 || trimmedName.length > 80) {
      setError(t("invalidName"));
      return;
    }
    if (!normalizedPhone(phone)) {
      setError(t("invalidPhone"));
      return;
    }
    const trimmedEmail = email.trim();
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError(t("invalidEmail"));
      return;
    }
    const trimmedNotes = notes.trim();
    if (trimmedNotes.length > 500) {
      setError(t("invalidNotes"));
      return;
    }
    setSaving(true);
    try {
      const failure = await onSubmit({
        name: trimmedName,
        phone: phone.trim(),
        email: trimmedEmail,
        notes: trimmedNotes,
        active,
      });
      if (failure) {
        setError(failure);
        return;
      }
      onClose();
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
      <DialogContent closeLabel={common("close")}>
        <DialogHeader>
          <DialogTitle>{customer ? t("editCustomer") : t("addCustomer")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)} noValidate>
          {error ? <Alert variant="error">{error}</Alert> : null}
          <div className="space-y-2">
            <Label htmlFor="customer-name">{t("customerFields.name")}</Label>
            <Input
              id="customer-name"
              maxLength={80}
              value={name}
              disabled={saving}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="customer-phone">{t("customerFields.phone")}</Label>
              <Input
                id="customer-phone"
                dir="ltr"
                maxLength={32}
                value={phone}
                disabled={saving}
                onChange={(event) => setPhone(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="customer-email">{t("customerFields.email")}</Label>
              <Input
                id="customer-email"
                dir="ltr"
                type="email"
                maxLength={120}
                value={email}
                disabled={saving}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="customer-notes">{t("customerFields.notes")}</Label>
            <textarea
              id="customer-notes"
              rows={3}
              maxLength={500}
              value={notes}
              disabled={saving}
              onChange={(event) => setNotes(event.target.value)}
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink shadow-sm transition-colors placeholder:text-muted/70 hover:border-line-strong focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40 disabled:opacity-70"
            />
          </div>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold text-ink">
            <input
              type="checkbox"
              className="h-4 w-4 accent-brand-600"
              checked={active}
              disabled={saving}
              onChange={(event) => setActive(event.target.checked)}
            />
            {t("customerFields.active")}
          </label>
          <DialogFooter>
            <Button variant="secondary" onClick={onClose} disabled={saving}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? t("saving") : t("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type CouponType = "fixed" | "percent";

function initialCouponValue(coupon: Coupon | null): string {
  if (!coupon) return "";
  return coupon.adjustment.type === "fixed"
    ? minorToAmountInput(coupon.adjustment.amountMinor)
    : basisPointsToPercentInput(coupon.adjustment.basisPoints);
}

interface CouponDialogProps {
  coupon: Coupon | null;
  onClose: () => void;
  onSubmit: (input: CouponInput) => Promise<string | null>;
}

export function CouponDialog({ coupon, onClose, onSubmit }: CouponDialogProps) {
  const t = useTranslations("customersPage");
  const common = useTranslations("common");
  const [code, setCode] = useState(coupon?.code ?? "");
  const [type, setType] = useState<CouponType>(coupon?.adjustment.type ?? "fixed");
  const [value, setValue] = useState(() => initialCouponValue(coupon));
  const [minSubtotal, setMinSubtotal] = useState(
    coupon ? minorToAmountInput(coupon.minSubtotalMinor) : "0.00",
  );
  const [maxUses, setMaxUses] = useState(coupon?.maxUses ? String(coupon.maxUses) : "");
  const [active, setActive] = useState(coupon?.active ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (saving) return;
    setError(null);

    const normalizedCode = code.trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9_-]{1,31}$/.test(normalizedCode)) {
      setError(t("invalidCouponCode"));
      return;
    }

    let adjustment: CouponInput["adjustment"];
    if (type === "fixed") {
      const amountMinor = parseAmountToMinor(value);
      if (amountMinor === null || amountMinor < 1) {
        setError(t("invalidCouponValue"));
        return;
      }
      adjustment = { type: "fixed", amountMinor };
    } else {
      const basisPoints = parsePercentToBasisPoints(value);
      if (basisPoints === null || basisPoints < 1) {
        setError(t("invalidCouponValue"));
        return;
      }
      adjustment = { type: "percent", basisPoints };
    }

    const minSubtotalMinor = minSubtotal.trim() === "" ? 0 : parseAmountToMinor(minSubtotal);
    if (minSubtotalMinor === null) {
      setError(t("invalidMinSubtotal"));
      return;
    }

    let parsedMaxUses: number | null = null;
    if (maxUses.trim() !== "") {
      if (!/^\d+$/.test(maxUses.trim())) {
        setError(t("invalidMaxUses"));
        return;
      }
      const numberValue = Number(maxUses.trim());
      if (!Number.isSafeInteger(numberValue) || numberValue < 1 || numberValue > 1_000_000) {
        setError(t("invalidMaxUses"));
        return;
      }
      parsedMaxUses = numberValue;
    }

    setSaving(true);
    try {
      const failure = await onSubmit({
        code: normalizedCode,
        adjustment,
        minSubtotalMinor,
        maxUses: parsedMaxUses,
        active,
      });
      if (failure) {
        setError(failure);
        return;
      }
      onClose();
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
          <DialogTitle>{coupon ? t("editCoupon") : t("addCoupon")}</DialogTitle>
          <DialogDescription>{t("couponDialogHint")}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)} noValidate>
          {error ? <Alert variant="error">{error}</Alert> : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="coupon-code">{t("couponCode")}</Label>
              <Input
                id="coupon-code"
                dir="ltr"
                maxLength={32}
                value={code}
                disabled={saving}
                onChange={(event) => setCode(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="coupon-type">{t("couponType")}</Label>
              <Select
                value={type}
                onValueChange={(next) => {
                  setType(next as CouponType);
                  setError(null);
                }}
              >
                <SelectTrigger id="coupon-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="fixed">{t("couponTypes.fixed")}</SelectItem>
                  <SelectItem value="percent">{t("couponTypes.percent")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="coupon-value">
                {type === "fixed" ? t("couponAmount") : t("couponPercent")}
              </Label>
              <Input
                id="coupon-value"
                dir="ltr"
                inputMode="decimal"
                autoComplete="off"
                value={value}
                disabled={saving}
                onChange={(event) => setValue(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="coupon-min-subtotal">{t("minSubtotal")}</Label>
              <Input
                id="coupon-min-subtotal"
                dir="ltr"
                inputMode="decimal"
                autoComplete="off"
                value={minSubtotal}
                disabled={saving}
                onChange={(event) => setMinSubtotal(event.target.value)}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="coupon-max-uses">{t("maxUses")}</Label>
            <Input
              id="coupon-max-uses"
              dir="ltr"
              inputMode="numeric"
              autoComplete="off"
              value={maxUses}
              disabled={saving}
              onChange={(event) => setMaxUses(event.target.value)}
            />
            <p className="text-xs text-muted">{t("maxUsesHint")}</p>
          </div>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold text-ink">
            <input
              type="checkbox"
              className="h-4 w-4 accent-brand-600"
              checked={active}
              disabled={saving}
              onChange={(event) => setActive(event.target.checked)}
            />
            {t("couponActive")}
          </label>
          <DialogFooter>
            <Button variant="secondary" onClick={onClose} disabled={saving}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? t("saving") : t("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
