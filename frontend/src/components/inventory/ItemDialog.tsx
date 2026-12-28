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
import type { InventoryItem, Supplier } from "@/lib/inventory-api";
import { formatQuantityMilli, parseQuantityToMilli } from "@/lib/inventory-format";

export interface ItemFormValues {
  name: string;
  unit: string;
  supplierId: string | null;
  reorderLevelMilli: number;
  openingStockMilli: number;
  notes: string;
  active: boolean;
}

interface ItemDialogProps {
  item: InventoryItem | null;
  suppliers: Supplier[];
  onClose: () => void;
  onSubmit: (values: ItemFormValues) => Promise<string | null>;
}

const NO_SUPPLIER = "none";

export function ItemDialog({ item, suppliers, onClose, onSubmit }: ItemDialogProps) {
  const t = useTranslations("inventoryPage");
  const common = useTranslations("common");
  const [name, setName] = useState(item?.name ?? "");
  const [unit, setUnit] = useState(item?.unit ?? "");
  const [supplierValue, setSupplierValue] = useState(item?.supplierId ?? NO_SUPPLIER);
  const [reorderInput, setReorderInput] = useState(
    item ? formatQuantityMilli(item.reorderLevelMilli) : "0",
  );
  const [openingInput, setOpeningInput] = useState("0");
  const [notes, setNotes] = useState(item?.notes ?? "");
  const [active, setActive] = useState(item?.active ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectableSuppliers = suppliers.filter(
    (supplier) => supplier.active || supplier.id === supplierValue,
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (saving) return;
    setError(null);
    const trimmedName = name.trim();
    if (trimmedName.length < 1 || trimmedName.length > 80) {
      setError(t("itemDialog.invalidName"));
      return;
    }
    const trimmedUnit = unit.trim();
    if (trimmedUnit.length < 1 || trimmedUnit.length > 20) {
      setError(t("itemDialog.invalidUnit"));
      return;
    }
    const reorderRaw = reorderInput.trim() === "" ? "0" : reorderInput;
    const reorderLevelMilli = parseQuantityToMilli(reorderRaw);
    if (reorderLevelMilli === null) {
      setError(t("itemDialog.invalidReorder"));
      return;
    }
    const openingRaw = openingInput.trim() === "" ? "0" : openingInput;
    const openingStockMilli = parseQuantityToMilli(openingRaw);
    if (openingStockMilli === null) {
      setError(t("itemDialog.invalidQuantity"));
      return;
    }
    const trimmedNotes = notes.trim();
    if (trimmedNotes.length > 500) {
      setError(t("itemDialog.invalidNotes"));
      return;
    }
    setSaving(true);
    try {
      const failure = await onSubmit({
        name: trimmedName,
        unit: trimmedUnit,
        supplierId: supplierValue === NO_SUPPLIER ? null : supplierValue,
        reorderLevelMilli,
        openingStockMilli: item ? 0 : openingStockMilli,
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
      <DialogContent closeLabel={common("close")} className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{item ? t("itemDialog.editTitle") : t("itemDialog.addTitle")}</DialogTitle>
          <DialogDescription>{t("itemDialog.description")}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)} noValidate>
          {error ? <Alert variant="error">{error}</Alert> : null}
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
            <div className="space-y-2">
              <Label htmlFor="item-name">{t("itemDialog.name")}</Label>
              <Input
                id="item-name"
                maxLength={80}
                value={name}
                disabled={saving}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="item-unit">{t("itemDialog.unit")}</Label>
              <Input
                id="item-unit"
                maxLength={20}
                placeholder={t("itemDialog.unitPlaceholder")}
                value={unit}
                disabled={saving}
                onChange={(event) => setUnit(event.target.value)}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="item-supplier">{t("itemDialog.supplier")}</Label>
              <Select value={supplierValue} onValueChange={setSupplierValue} disabled={saving}>
                <SelectTrigger id="item-supplier">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_SUPPLIER}>{t("itemDialog.noSupplier")}</SelectItem>
                  {selectableSuppliers.map((supplier) => (
                    <SelectItem key={supplier.id} value={supplier.id}>
                      {supplier.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="item-reorder">{t("itemDialog.reorderLevel")}</Label>
              <Input
                id="item-reorder"
                dir="ltr"
                inputMode="decimal"
                autoComplete="off"
                value={reorderInput}
                disabled={saving}
                onChange={(event) => setReorderInput(event.target.value)}
              />
            </div>
          </div>
          {!item ? (
            <div className="space-y-2">
              <Label htmlFor="item-opening">{t("itemDialog.openingStock")}</Label>
              <Input
                id="item-opening"
                dir="ltr"
                inputMode="decimal"
                autoComplete="off"
                value={openingInput}
                disabled={saving}
                onChange={(event) => setOpeningInput(event.target.value)}
              />
              <p className="text-xs text-muted">{t("itemDialog.openingStockHint")}</p>
            </div>
          ) : null}
          <div className="space-y-2">
            <Label htmlFor="item-notes">{t("itemDialog.notes")}</Label>
            <textarea
              id="item-notes"
              rows={2}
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
            {t("itemDialog.active")}
          </label>
          <DialogFooter>
            <Button variant="secondary" onClick={onClose} disabled={saving}>
              {common("cancel")}
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? t("saving") : common("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
