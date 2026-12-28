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
  INVENTORY_MANUAL_MOVEMENT_TYPES,
  type InventoryItem,
  type InventoryMovementInput,
  type ManualInventoryMovementType,
} from "@/lib/inventory-api";
import {
  formatQuantityMilli,
  parseQuantityToMilli,
  parseSignedQuantityToMilli,
} from "@/lib/inventory-format";

interface MovementDialogProps {
  items: InventoryItem[];
  initialItemId: string;
  onClose: () => void;
  onSubmit: (itemId: string, input: InventoryMovementInput) => Promise<string | null>;
}

const HINT_KEYS: Record<ManualInventoryMovementType, string> = {
  purchase: "movementDialog.purchaseHint",
  adjustment: "movementDialog.adjustmentHint",
  waste: "movementDialog.wasteHint",
};

export function MovementDialog({ items, initialItemId, onClose, onSubmit }: MovementDialogProps) {
  const t = useTranslations("inventoryPage");
  const common = useTranslations("common");
  const [itemId, setItemId] = useState(initialItemId);
  const [type, setType] = useState<ManualInventoryMovementType>("purchase");
  const [quantityInput, setQuantityInput] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedItem = items.find((item) => item.id === itemId);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (saving) return;
    setError(null);
    let quantityMilli: number | null;
    if (type === "adjustment") {
      quantityMilli = parseSignedQuantityToMilli(quantityInput);
      if (quantityMilli === null || quantityMilli === 0) {
        setError(t("movementDialog.invalidAdjustment"));
        return;
      }
    } else {
      quantityMilli = parseQuantityToMilli(quantityInput);
      if (quantityMilli === null || quantityMilli <= 0) {
        setError(t("movementDialog.invalidQuantity"));
        return;
      }
    }
    const trimmedNote = note.trim();
    if (trimmedNote.length > 200 || (type !== "purchase" && trimmedNote.length === 0)) {
      setError(t("movementDialog.invalidNote"));
      return;
    }
    if (!itemId) return;
    setSaving(true);
    try {
      const failure = await onSubmit(itemId, { type, quantityMilli, note: trimmedNote });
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
          <DialogTitle>{t("movementDialog.title")}</DialogTitle>
          <DialogDescription>{t("movementDialog.description")}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)} noValidate>
          {error ? <Alert variant="error">{error}</Alert> : null}
          <div className="space-y-2">
            <Label htmlFor="movement-item">{t("movementDialog.item")}</Label>
            <Select value={itemId} onValueChange={setItemId} disabled={saving}>
              <SelectTrigger id="movement-item">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {items.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name} · <span dir="ltr">{item.unit}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {selectedItem ? (
              <p className="text-xs text-muted">
                {t("movementDialog.currentStock", {
                  quantity: formatQuantityMilli(selectedItem.stockMilli),
                  unit: selectedItem.unit,
                })}
              </p>
            ) : null}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="movement-type">{t("movementDialog.type")}</Label>
              <Select
                value={type}
                onValueChange={(value) => {
                  setType(value as ManualInventoryMovementType);
                  setError(null);
                }}
                disabled={saving}
              >
                <SelectTrigger id="movement-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {INVENTORY_MANUAL_MOVEMENT_TYPES.map((option) => (
                    <SelectItem key={option} value={option}>
                      {t(`movementTypes.${option}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="movement-quantity">{t("movementDialog.quantity")}</Label>
              <Input
                id="movement-quantity"
                dir="ltr"
                inputMode="decimal"
                autoComplete="off"
                value={quantityInput}
                disabled={saving}
                onChange={(event) => setQuantityInput(event.target.value)}
              />
            </div>
          </div>
          <p className="text-xs text-muted">{t(HINT_KEYS[type])}</p>
          <div className="space-y-2">
            <Label htmlFor="movement-note">{t("movementDialog.note")}</Label>
            <Input
              id="movement-note"
              maxLength={200}
              placeholder={t("movementDialog.notePlaceholder")}
              value={note}
              disabled={saving}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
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
