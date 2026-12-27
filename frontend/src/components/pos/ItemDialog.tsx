"use client";

import { useState } from "react";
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
import { Label } from "@/components/ui/label";
import { Money } from "@/components/ui/money";
import type { Addon, AddonGroup, Product } from "@/lib/catalog-api";
import type { OrderItem } from "@/lib/orders-api";

export interface ItemSubmitAddon {
  addonId: string;
  quantity: number;
}

export interface ItemDialogSubmit {
  productId: string;
  variantId: string | null;
  quantity: number;
  notes: string;
  addons?: ItemSubmitAddon[];
}

interface ItemDialogProps {
  product: Product | null;
  item: OrderItem | null;
  displayName: string;
  addonGroups: AddonGroup[];
  currency: string;
  onClose: () => void;
  onSubmit: (input: ItemDialogSubmit) => Promise<string | null>;
}

interface ActiveGroup {
  group: AddonGroup;
  addons: Addon[];
  minimum: number;
  maximum: number | null;
}

function initialStateFor(
  product: Product | null,
  item: OrderItem | null,
): {
  variantId: string;
  selected: Record<string, number>;
  quantity: number;
  notes: string;
} {
  const selected: Record<string, number> = {};
  if (item) {
    for (const addon of item.addons) {
      if (addon.addonId) selected[addon.addonId] = addon.quantity;
    }
  }
  return {
    variantId: item?.variantId ?? "base",
    selected,
    quantity: item?.quantity ?? 1,
    notes: item?.notes ?? "",
  };
}

export function ItemDialog({
  product,
  item,
  displayName,
  addonGroups,
  currency,
  onClose,
  onSubmit,
}: ItemDialogProps) {
  const t = useTranslations("posPage");
  const common = useTranslations("common");
  const [initial] = useState(() => initialStateFor(product, item));
  const [variantId, setVariantId] = useState(initial.variantId);
  const [selected, setSelected] = useState<Record<string, number>>(initial.selected);
  const [quantity, setQuantity] = useState(initial.quantity);
  const [notes, setNotes] = useState(initial.notes);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isEdit = item !== null;
  const activeVariants = product ? product.variants.filter((variant) => variant.active) : [];
  const activeGroups: ActiveGroup[] = product
    ? product.addonGroupIds
        .map((groupId) => addonGroups.find((group) => group.id === groupId))
        .filter((group): group is AddonGroup => Boolean(group && group.active))
        .map((group) => ({
          group,
          addons: group.addons.filter((addon) => addon.active),
          minimum: Math.max(group.minSelections, group.required ? 1 : 0),
          maximum: group.maxSelections,
        }))
    : [];
  const canEditAddons = !isEdit || Boolean(product);

  function ruleHint(group: ActiveGroup): string | null {
    const { minimum, maximum } = group;
    if (minimum > 0 && maximum !== null) {
      return t("itemDialog.selectionRange", { min: minimum, max: maximum });
    }
    if (maximum !== null) return t("itemDialog.selectionMax", { max: maximum });
    if (minimum > 0) return t("itemDialog.selectionMin", { min: minimum });
    return null;
  }

  function groupCount(group: AddonGroup): number {
    return group.addons.filter((addon) => (selected[addon.id] ?? 0) > 0).length;
  }

  function groupViolation(group: ActiveGroup): string | null {
    const count = groupCount(group.group);
    if (count < group.minimum || (group.maximum !== null && count > group.maximum)) {
      return t("itemDialog.requiredGroups");
    }
    return null;
  }

  function changeAddon(group: ActiveGroup, addonId: string, delta: number): void {
    setError(null);
    setSelected((previous) => {
      const current = previous[addonId] ?? 0;
      const next = current + delta;
      if (next <= 0) {
        const copy = { ...previous };
        delete copy[addonId];
        return copy;
      }
      if (current <= 0 && group.maximum !== null) {
        const count = group.addons.filter((addon) => (previous[addon.id] ?? 0) > 0).length;
        if (count >= group.maximum) return previous;
      }
      return { ...previous, [addonId]: Math.min(999, next) };
    });
  }

  async function handleSubmit(): Promise<void> {
    if (saving) return;
    setError(null);

    if (canEditAddons) {
      for (const group of activeGroups) {
        if (groupViolation(group)) {
          setError(t("itemDialog.requiredGroups"));
          return;
        }
      }
    }

    const addons = canEditAddons
      ? Object.entries(selected)
          .filter(([, qty]) => qty > 0)
          .map(([addonId, addonQuantity]) => ({ addonId, quantity: addonQuantity }))
      : undefined;

    setSaving(true);
    try {
      const failure = await onSubmit({
        productId: product?.id ?? item?.productId ?? "",
        variantId: !isEdit && variantId !== "base" ? variantId : null,
        quantity,
        notes: notes.trim(),
        ...(addons !== undefined ? { addons } : {}),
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

  const title = isEdit ? t("itemDialog.editTitle") : t("itemDialog.addTitle");

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !saving) onClose();
      }}
    >
      <DialogContent closeLabel={common("close")} className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{displayName}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {error ? <Alert variant="error">{error}</Alert> : null}

          {!isEdit && activeVariants.length > 0 ? (
            <div className="space-y-2">
              <Label>{t("itemDialog.variant")}</Label>
              <div className="grid gap-2 sm:grid-cols-2" role="radiogroup">
                <button
                  type="button"
                  role="radio"
                  aria-checked={variantId === "base"}
                  onClick={() => setVariantId("base")}
                  className={`flex min-h-11 items-center justify-between gap-2 rounded-xl border px-3.5 text-sm font-semibold transition-colors ${
                    variantId === "base"
                      ? "border-accent bg-accent-soft text-accent-soft-ink"
                      : "border-line bg-surface text-ink hover:bg-surface-hover"
                  }`}
                >
                  <span>{t("itemDialog.defaultVariant")}</span>
                  <Money
                    amount={(product?.priceMinor ?? 0) / 100}
                    currency={currency}
                    className="text-xs"
                  />
                </button>
                {activeVariants.map((variant) => {
                  const checked = variantId === variant.id;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      onClick={() => setVariantId(variant.id)}
                      className={`flex min-h-11 items-center justify-between gap-2 rounded-xl border px-3.5 text-sm font-semibold transition-colors ${
                        checked
                          ? "border-accent bg-accent-soft text-accent-soft-ink"
                          : "border-line bg-surface text-ink hover:bg-surface-hover"
                      }`}
                    >
                      <span>{variant.name}</span>
                      <Money
                        amount={variant.priceMinor / 100}
                        currency={currency}
                        className="text-xs"
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {canEditAddons ? (
            <div className="space-y-3">
              <Label>{t("itemDialog.addons")}</Label>
              {activeGroups.length === 0 ? (
                <p className="text-sm text-muted">{t("itemDialog.noAddons")}</p>
              ) : (
                activeGroups.map((activeGroup) => {
                  const hint = ruleHint(activeGroup);
                  const violation = groupViolation(activeGroup);
                  const count = groupCount(activeGroup.group);
                  const atMax = activeGroup.maximum !== null && count >= activeGroup.maximum;
                  return (
                    <div
                      key={activeGroup.group.id}
                      className="space-y-2 rounded-xl border border-line bg-surface-2/50 p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-extrabold text-ink">
                            {activeGroup.group.name}
                          </span>
                          <Badge variant={activeGroup.minimum > 0 ? "brand" : "neutral"}>
                            {activeGroup.minimum > 0
                              ? t("itemDialog.required")
                              : t("itemDialog.optional")}
                          </Badge>
                        </div>
                        {hint ? <span className="text-xs text-muted">{hint}</span> : null}
                      </div>

                      {activeGroup.addons.length === 0 ? (
                        <p className="text-xs text-muted">{t("itemDialog.noAddons")}</p>
                      ) : (
                        <ul className="space-y-1.5">
                          {activeGroup.addons.map((addon) => {
                            const selectedQty = selected[addon.id] ?? 0;
                            const isSelected = selectedQty > 0;
                            return (
                              <li
                                key={addon.id}
                                className="flex min-h-11 items-center justify-between gap-2 rounded-lg bg-surface px-3 py-1.5"
                              >
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-semibold text-ink">
                                    {addon.name}
                                  </p>
                                  <Money
                                    amount={addon.priceMinor / 100}
                                    currency={currency}
                                    className="text-xs text-muted"
                                  />
                                </div>
                                {isSelected ? (
                                  <div className="flex items-center gap-1">
                                    <Button
                                      variant="secondary"
                                      size="icon"
                                      aria-label={t("itemDialog.removeAddon", {
                                        name: addon.name,
                                      })}
                                      onClick={() => changeAddon(activeGroup, addon.id, -1)}
                                    >
                                      <AppIcon name="minus" />
                                    </Button>
                                    <span className="w-8 text-center text-sm font-bold tabular-nums">
                                      {selectedQty}
                                    </span>
                                    <Button
                                      variant="secondary"
                                      size="icon"
                                      aria-label={t("itemDialog.addAddon", {
                                        name: addon.name,
                                      })}
                                      disabled={selectedQty >= 999}
                                      onClick={() => changeAddon(activeGroup, addon.id, 1)}
                                    >
                                      <AppIcon name="plus" />
                                    </Button>
                                  </div>
                                ) : (
                                  <Button
                                    variant="secondary"
                                    size="icon"
                                    aria-label={t("itemDialog.addAddon", { name: addon.name })}
                                    disabled={atMax}
                                    onClick={() => changeAddon(activeGroup, addon.id, 1)}
                                  >
                                    <AppIcon name="plus" />
                                  </Button>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                      {violation ? (
                        <p className="text-xs font-semibold text-danger">{violation}</p>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          ) : null}

          <div className="space-y-2">
            <Label>{t("quantity")}</Label>
            <div className="flex items-center gap-3">
              <Button
                variant="secondary"
                size="icon"
                aria-label={t("decreaseQuantity")}
                disabled={quantity <= 1}
                onClick={() => setQuantity((value) => Math.max(1, value - 1))}
              >
                <AppIcon name="minus" />
              </Button>
              <span className="min-w-10 text-center text-base font-extrabold tabular-nums">
                {quantity}
              </span>
              <Button
                variant="secondary"
                size="icon"
                aria-label={t("increaseQuantity")}
                disabled={quantity >= 999}
                onClick={() => setQuantity((value) => Math.min(999, value + 1))}
              >
                <AppIcon name="plus" />
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="pos-item-notes">{t("itemDialog.itemNotes")}</Label>
            <textarea
              id="pos-item-notes"
              rows={2}
              maxLength={300}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder={t("itemDialog.itemNotesPlaceholder")}
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink shadow-sm transition-colors placeholder:text-muted/70 hover:border-line-strong focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            {common("cancel")}
          </Button>
          <Button onClick={() => void handleSubmit()} disabled={saving}>
            {saving
              ? t("itemDialog.saving")
              : isEdit
                ? t("itemDialog.save")
                : t("itemDialog.addToOrder")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
