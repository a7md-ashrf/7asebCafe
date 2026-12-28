"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "use-intl";
import { ItemDialog, type ItemFormValues } from "@/components/inventory/ItemDialog";
import { ItemHistoryDialog } from "@/components/inventory/ItemHistoryDialog";
import { ItemsPanel } from "@/components/inventory/ItemsPanel";
import { MovementDialog } from "@/components/inventory/MovementDialog";
import { MovementsPanel } from "@/components/inventory/MovementsPanel";
import { RecipeDialog } from "@/components/inventory/RecipeDialog";
import { RecipesPanel } from "@/components/inventory/RecipesPanel";
import { SupplierDialog } from "@/components/inventory/SupplierDialog";
import { SuppliersPanel } from "@/components/inventory/SuppliersPanel";
import { Alert } from "@/components/ui/alert";
import { AppIcon } from "@/components/ui/app-icon";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toaster";
import { useAuth } from "@/lib/auth-store";
import { catalogApi, type Product } from "@/lib/catalog-api";
import {
  inventoryApi,
  type InventoryItem,
  type InventoryItemPatch,
  type InventoryMovement,
  type InventoryMovementInput,
  type ProductRecipe,
  type RecipeInput,
  type Supplier,
  type SupplierInput,
} from "@/lib/inventory-api";
import { useInventoryErrorMessage } from "@/lib/use-inventory-error";

type InventoryTab = "items" | "recipes" | "movements" | "suppliers";

export function InventoryScreen() {
  const t = useTranslations("inventoryPage");
  const auth = useAuth();
  const canView = auth.permissions.includes("inventory.view");
  const canManage = auth.permissions.includes("inventory.manage");
  const describeError = useInventoryErrorMessage();

  const [tab, setTab] = useState<InventoryTab>("items");
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshCounter, setRefreshCounter] = useState(0);
  const requestIdRef = useRef("");
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [recipes, setRecipes] = useState<ProductRecipe[]>([]);
  const [products, setProducts] = useState<Product[]>([]);

  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [movementsState, setMovementsState] = useState<"loading" | "ready" | "error">("loading");
  const [movementsError, setMovementsError] = useState<string | null>(null);
  const [movementsCounter, setMovementsCounter] = useState(0);
  const movementsRequestIdRef = useRef("");

  const [supplierDialog, setSupplierDialog] = useState<{ supplier: Supplier | null } | null>(null);
  const [itemDialog, setItemDialog] = useState<{ item: InventoryItem | null } | null>(null);
  const [movementDialog, setMovementDialog] = useState<{ itemId: string } | null>(null);
  const [historyDialog, setHistoryDialog] = useState<{ item: InventoryItem } | null>(null);
  const [recipeDialog, setRecipeDialog] = useState<{ recipe: ProductRecipe | null } | null>(null);

  useEffect(() => {
    if (!canView) return;
    let active = true;
    const requestId = `inventory:${refreshCounter}`;
    requestIdRef.current = requestId;
    Promise.all([
      inventoryApi.listItems(),
      inventoryApi.listSuppliers(),
      inventoryApi.listRecipes(),
      catalogApi.listProducts(),
    ])
      .then(([loadedItems, loadedSuppliers, loadedRecipes, loadedProducts]) => {
        if (!active || requestIdRef.current !== requestId) return;
        setItems(loadedItems);
        setSuppliers(loadedSuppliers);
        setRecipes(loadedRecipes);
        setProducts(loadedProducts);
        setLoadState("ready");
      })
      .catch((problem: unknown) => {
        if (!active || requestIdRef.current !== requestId) return;
        setLoadError(describeError(problem));
        setLoadState("error");
      });
    return () => {
      active = false;
    };
  }, [canView, refreshCounter, describeError]);

  useEffect(() => {
    if (!canView || tab !== "movements") return;
    let active = true;
    const requestId = `movements:${refreshCounter}:${movementsCounter}`;
    movementsRequestIdRef.current = requestId;
    inventoryApi
      .listMovements({ limit: 200 })
      .then((loaded) => {
        if (!active || movementsRequestIdRef.current !== requestId) return;
        setMovements(loaded);
        setMovementsState("ready");
      })
      .catch((problem: unknown) => {
        if (!active || movementsRequestIdRef.current !== requestId) return;
        setMovementsError(describeError(problem));
        setMovementsState("error");
      });
    return () => {
      active = false;
    };
  }, [canView, tab, refreshCounter, movementsCounter, describeError]);

  if (!canView) {
    return (
      <EmptyState
        icon={<AppIcon name="lock" className="h-5 w-5" />}
        title={t("accessDeniedTitle")}
        description={t("accessDeniedDescription")}
      />
    );
  }

  function handleTabChange(value: string): void {
    const next = value as InventoryTab;
    setTab(next);
    if (next === "movements") {
      setMovementsState("loading");
      setMovementsError(null);
    }
  }

  function handleRefresh(): void {
    setLoadState("loading");
    setLoadError(null);
    if (tab === "movements") {
      setMovementsState("loading");
      setMovementsError(null);
    }
    setRefreshCounter((value) => value + 1);
  }

  function handleReloadMovements(): void {
    setMovementsState("loading");
    setMovementsError(null);
    setMovementsCounter((value) => value + 1);
  }

  async function handleSupplierSubmit(values: SupplierInput): Promise<string | null> {
    try {
      if (supplierDialog?.supplier) {
        await inventoryApi.updateSupplier(supplierDialog.supplier.id, values);
        toast.success(t("suppliers.updated"));
      } else {
        await inventoryApi.createSupplier(values);
        toast.success(t("suppliers.created"));
      }
      setRefreshCounter((value) => value + 1);
      return null;
    } catch (problem) {
      return describeError(problem);
    }
  }

  async function handleItemSubmit(values: ItemFormValues): Promise<string | null> {
    try {
      if (itemDialog?.item) {
        const patch: InventoryItemPatch = {
          name: values.name,
          unit: values.unit,
          supplierId: values.supplierId,
          reorderLevelMilli: values.reorderLevelMilli,
          notes: values.notes,
          active: values.active,
        };
        await inventoryApi.updateItem(itemDialog.item.id, patch);
        toast.success(t("items.updated"));
      } else {
        await inventoryApi.createItem(values);
        toast.success(t("items.created"));
      }
      setRefreshCounter((value) => value + 1);
      return null;
    } catch (problem) {
      return describeError(problem);
    }
  }

  async function handleMovementSubmit(
    itemId: string,
    input: InventoryMovementInput,
  ): Promise<string | null> {
    try {
      await inventoryApi.recordMovement(itemId, input);
      toast.success(t("movementDialog.saved"));
      setRefreshCounter((value) => value + 1);
      return null;
    } catch (problem) {
      return describeError(problem);
    }
  }

  async function handleRecipeSubmit(productId: string, input: RecipeInput): Promise<string | null> {
    try {
      await inventoryApi.saveRecipe(productId, input);
      toast.success(input.items.length === 0 ? t("recipes.cleared") : t("recipes.saved"));
      setRefreshCounter((value) => value + 1);
      return null;
    } catch (problem) {
      return describeError(problem);
    }
  }

  async function handleDeleteItem(item: InventoryItem): Promise<void> {
    if (!window.confirm(t("items.deleteConfirm"))) return;
    try {
      await inventoryApi.deleteItem(item.id);
      toast.success(t("items.deleted"));
      setRefreshCounter((value) => value + 1);
    } catch (problem) {
      toast.error(describeError(problem));
    }
  }

  async function handleDeleteSupplier(supplier: Supplier): Promise<void> {
    if (!window.confirm(t("suppliers.deleteConfirm"))) return;
    try {
      await inventoryApi.deleteSupplier(supplier.id);
      toast.success(t("suppliers.deleted"));
      setRefreshCounter((value) => value + 1);
    } catch (problem) {
      toast.error(describeError(problem));
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black tracking-tight text-ink">{t("title")}</h2>
          <p className="mt-1.5 text-sm leading-6 text-muted">{t("description")}</p>
        </div>
        <Button variant="secondary" disabled={loadState === "loading"} onClick={handleRefresh}>
          <AppIcon name="rotate-ccw" />
          {t("refresh")}
        </Button>
      </div>

      {loadState === "loading" ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted">{t("loading")}</CardContent>
        </Card>
      ) : loadState === "error" ? (
        <div className="space-y-3">
          <Alert variant="error">{loadError ?? t("loadError")}</Alert>
          <Button variant="secondary" onClick={handleRefresh}>
            {t("retry")}
          </Button>
        </div>
      ) : (
        <>
          {!canManage ? <Alert variant="info">{t("readOnlyHint")}</Alert> : null}
          <Tabs value={tab} onValueChange={handleTabChange}>
            <TabsList className="flex flex-wrap">
              <TabsTrigger value="items">{t("tabs.items")}</TabsTrigger>
              <TabsTrigger value="recipes">{t("tabs.recipes")}</TabsTrigger>
              <TabsTrigger value="movements">{t("tabs.movements")}</TabsTrigger>
              <TabsTrigger value="suppliers">{t("tabs.suppliers")}</TabsTrigger>
            </TabsList>

            <TabsContent value="items">
              <ItemsPanel
                items={items}
                canManage={canManage}
                onAdd={() => setItemDialog({ item: null })}
                onEdit={(item) => setItemDialog({ item })}
                onDelete={(item) => void handleDeleteItem(item)}
                onMovement={(item) => setMovementDialog({ itemId: item.id })}
                onHistory={(item) => setHistoryDialog({ item })}
              />
            </TabsContent>

            <TabsContent value="recipes">
              <RecipesPanel
                recipes={recipes}
                canManage={canManage}
                onAdd={() => setRecipeDialog({ recipe: null })}
                onEdit={(recipe) => setRecipeDialog({ recipe })}
              />
            </TabsContent>

            <TabsContent value="movements">
              <MovementsPanel
                movements={movements}
                state={movementsState}
                error={movementsError}
                onReload={handleReloadMovements}
              />
            </TabsContent>

            <TabsContent value="suppliers">
              <SuppliersPanel
                suppliers={suppliers}
                canManage={canManage}
                onAdd={() => setSupplierDialog({ supplier: null })}
                onEdit={(supplier) => setSupplierDialog({ supplier })}
                onDelete={(supplier) => void handleDeleteSupplier(supplier)}
              />
            </TabsContent>
          </Tabs>
        </>
      )}

      {supplierDialog ? (
        <SupplierDialog
          supplier={supplierDialog.supplier}
          onClose={() => setSupplierDialog(null)}
          onSubmit={handleSupplierSubmit}
        />
      ) : null}

      {itemDialog ? (
        <ItemDialog
          item={itemDialog.item}
          suppliers={suppliers}
          onClose={() => setItemDialog(null)}
          onSubmit={handleItemSubmit}
        />
      ) : null}

      {movementDialog ? (
        <MovementDialog
          items={items}
          initialItemId={movementDialog.itemId}
          onClose={() => setMovementDialog(null)}
          onSubmit={handleMovementSubmit}
        />
      ) : null}

      {historyDialog ? (
        <ItemHistoryDialog item={historyDialog.item} onClose={() => setHistoryDialog(null)} />
      ) : null}

      {recipeDialog ? (
        <RecipeDialog
          recipe={recipeDialog.recipe}
          products={products}
          items={items}
          existingRecipes={recipes}
          onClose={() => setRecipeDialog(null)}
          onSubmit={handleRecipeSubmit}
        />
      ) : null}
    </div>
  );
}
