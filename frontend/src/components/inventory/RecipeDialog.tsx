"use client";

import { useRef, useState, type FormEvent } from "react";
import { useTranslations } from "use-intl";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Product } from "@/lib/catalog-api";
import type {
  InventoryItem,
  ProductRecipe,
  RecipeInput,
  RecipeItemInput,
} from "@/lib/inventory-api";
import { formatQuantityMilli, parseQuantityToMilli } from "@/lib/inventory-format";

interface RecipeLineDraft {
  key: number;
  itemId: string;
  quantityInput: string;
}

interface RecipeDialogProps {
  recipe: ProductRecipe | null;
  products: Product[];
  items: InventoryItem[];
  existingRecipes: ProductRecipe[];
  onClose: () => void;
  onSubmit: (productId: string, input: RecipeInput) => Promise<string | null>;
}

export function RecipeDialog({
  recipe,
  products,
  items,
  existingRecipes,
  onClose,
  onSubmit,
}: RecipeDialogProps) {
  const t = useTranslations("inventoryPage");
  const common = useTranslations("common");
  const takenProductIds = new Set(existingRecipes.map((entry) => entry.productId));
  const availableProducts = products.filter((product) => !takenProductIds.has(product.id));
  const [productId, setProductId] = useState(recipe?.productId ?? availableProducts[0]?.id ?? "");
  const [lines, setLines] = useState<RecipeLineDraft[]>(() =>
    (recipe?.lines ?? []).map((line, index) => ({
      key: index,
      itemId: line.itemId,
      quantityInput: formatQuantityMilli(line.quantityMilli),
    })),
  );
  const nextKeyRef = useRef(recipe?.lines.length ?? 0);
  const [saving, setSaving] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = saving || clearing;

  function addLine(): void {
    const key = nextKeyRef.current;
    nextKeyRef.current += 1;
    setLines((previous) => [...previous, { key, itemId: "", quantityInput: "" }]);
  }

  function updateLine(key: number, patch: Partial<RecipeLineDraft>): void {
    setLines((previous) =>
      previous.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    );
  }

  function removeLine(key: number): void {
    setLines((previous) => previous.filter((line) => line.key !== key));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    setError(null);
    if (!productId) {
      setError(t("recipeDialog.invalidProduct"));
      return;
    }
    if (lines.length === 0) {
      setError(t("recipeDialog.emptyRecipe"));
      return;
    }
    const parsedItems: RecipeItemInput[] = [];
    const seen = new Set<string>();
    for (const line of lines) {
      if (!line.itemId) {
        setError(t("recipeDialog.invalidLine"));
        return;
      }
      if (seen.has(line.itemId)) {
        setError(t("recipeDialog.duplicateItem"));
        return;
      }
      const quantityMilli = parseQuantityToMilli(line.quantityInput);
      if (quantityMilli === null || quantityMilli <= 0) {
        setError(t("recipeDialog.invalidQuantity"));
        return;
      }
      seen.add(line.itemId);
      parsedItems.push({ itemId: line.itemId, quantityMilli });
    }
    setSaving(true);
    try {
      const failure = await onSubmit(productId, { items: parsedItems });
      if (failure) {
        setError(failure);
        return;
      }
      onClose();
    } finally {
      setSaving(false);
    }
  }

  async function handleClear(): Promise<void> {
    if (!recipe || busy) return;
    if (!window.confirm(t("recipeDialog.confirmClear"))) return;
    setError(null);
    setClearing(true);
    try {
      const failure = await onSubmit(recipe.productId, { items: [] });
      if (failure) {
        setError(failure);
        return;
      }
      onClose();
    } finally {
      setClearing(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
    >
      <DialogContent closeLabel={common("close")} className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {recipe ? t("recipeDialog.editTitle") : t("recipeDialog.addTitle")}
          </DialogTitle>
          <DialogDescription>{t("recipeDialog.description")}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)} noValidate>
          {error ? <Alert variant="error">{error}</Alert> : null}
          <div className="space-y-2">
            <Label htmlFor="recipe-product">{t("recipeDialog.product")}</Label>
            {recipe ? (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface-2/40 px-3.5 py-2.5 text-sm font-semibold text-ink">
                <span>{recipe.productName}</span>
                {!recipe.productActive ? (
                  <Badge variant="neutral">{t("recipes.inactiveProduct")}</Badge>
                ) : null}
              </div>
            ) : availableProducts.length === 0 ? (
              <Alert variant="info">{t("recipeDialog.noProductsAvailable")}</Alert>
            ) : (
              <Select value={productId} onValueChange={setProductId} disabled={busy}>
                <SelectTrigger id="recipe-product">
                  <SelectValue placeholder={t("recipeDialog.chooseProduct")} />
                </SelectTrigger>
                <SelectContent>
                  {availableProducts.map((product) => (
                    <SelectItem key={product.id} value={product.id}>
                      {product.name}
                      {!product.active ? ` · ${t("recipes.inactiveProduct")}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label>{t("recipeDialog.ingredients")}</Label>
              <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={addLine}>
                {t("recipeDialog.addIngredient")}
              </Button>
            </div>
            {lines.length === 0 ? (
              <p className="text-sm text-muted">{t("recipeDialog.noIngredients")}</p>
            ) : (
              <div className="space-y-2">
                {lines.map((line) => {
                  const selectedItem = items.find((item) => item.id === line.itemId);
                  const options = items.filter((item) => item.active || item.id === line.itemId);
                  return (
                    <div
                      key={line.key}
                      className="grid gap-3 rounded-xl border border-line p-3 sm:grid-cols-[minmax(0,1fr)_9rem_auto] sm:items-end"
                    >
                      <div className="space-y-1.5">
                        <Label htmlFor={`recipe-item-${line.key}`} className="text-xs text-muted">
                          {t("recipeDialog.item")}
                        </Label>
                        <Select
                          value={line.itemId}
                          onValueChange={(value) => updateLine(line.key, { itemId: value })}
                          disabled={busy}
                        >
                          <SelectTrigger id={`recipe-item-${line.key}`}>
                            <SelectValue placeholder={t("recipeDialog.chooseItem")} />
                          </SelectTrigger>
                          <SelectContent>
                            {options.map((item) => (
                              <SelectItem key={item.id} value={item.id}>
                                {item.name} · {item.unit}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor={`recipe-qty-${line.key}`} className="text-xs text-muted">
                          {t("recipeDialog.quantity")}
                          {selectedItem ? ` (${selectedItem.unit})` : ""}
                        </Label>
                        <Input
                          id={`recipe-qty-${line.key}`}
                          dir="ltr"
                          inputMode="decimal"
                          autoComplete="off"
                          value={line.quantityInput}
                          disabled={busy}
                          onChange={(event) =>
                            updateLine(line.key, { quantityInput: event.target.value })
                          }
                        />
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        onClick={() => removeLine(line.key)}
                      >
                        {t("recipeDialog.remove")}
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {recipe ? (
            <div>
              <Button
                type="button"
                variant="secondary"
                className="text-danger hover:bg-danger/10 hover:text-danger"
                disabled={busy}
                onClick={() => void handleClear()}
              >
                {clearing ? t("saving") : t("recipeDialog.clear")}
              </Button>
            </div>
          ) : null}

          <DialogFooter>
            <Button variant="secondary" onClick={onClose} disabled={busy}>
              {common("cancel")}
            </Button>
            <Button type="submit" disabled={busy || (!recipe && availableProducts.length === 0)}>
              {saving ? t("saving") : common("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
