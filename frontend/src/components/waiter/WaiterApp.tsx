"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "use-intl";
import { OrderStatusBadge, TableStatusBadge } from "@/components/orders/OrderBadges";
import { ItemDialog, type ItemDialogSubmit } from "@/components/pos/ItemDialog";
import { ServiceHeader } from "@/components/service/ServiceHeader";
import { WaiterOrderPanel } from "@/components/waiter/WaiterOrderPanel";
import { Alert } from "@/components/ui/alert";
import { AppIcon } from "@/components/ui/app-icon";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { useAuth } from "@/lib/auth-store";
import { catalogApi, type AddonGroup, type Category, type Product } from "@/lib/catalog-api";
import { customersApi, type Customer } from "@/lib/customers-api";
import { ordersApi, type Order, type OrderItem } from "@/lib/orders-api";
import { storeApi, type StoreProfile } from "@/lib/store-api";
import { tablesApi, type DiningTable } from "@/lib/tables-api";
import { useOrderErrorMessage } from "@/lib/use-order-error";

interface ItemDialogState {
  product: Product | null;
  item: OrderItem | null;
  displayName: string;
}

function chipClass(active: boolean): string {
  return `min-h-11 rounded-full border px-4 text-sm font-semibold transition-colors ${
    active
      ? "border-accent bg-accent text-on-accent"
      : "border-line bg-surface text-muted hover:bg-surface-hover hover:text-ink"
  }`;
}

export function WaiterApp() {
  const w = useTranslations("waiterPage");
  const pos = useTranslations("posPage");
  const tablesT = useTranslations("tablesPage");
  const common = useTranslations("common");
  const auth = useAuth();
  const describeError = useOrderErrorMessage();
  const canUse =
    auth.permissions.includes("tables.view") && auth.permissions.includes("orders.manage");

  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshCounter, setRefreshCounter] = useState(0);
  const requestIdRef = useRef("");

  const [profile, setProfile] = useState<StoreProfile | null>(null);
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [addonGroups, setAddonGroups] = useState<AddonGroup[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);

  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  const [busy, setBusy] = useState(false);
  const [busyTableId, setBusyTableId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [itemDialog, setItemDialog] = useState<ItemDialogState | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");

  useEffect(() => {
    if (!canUse) return;
    let active = true;
    const requestId = `waiter:${refreshCounter}`;
    requestIdRef.current = requestId;
    Promise.all([
      storeApi.getProfile(),
      tablesApi.listTables(),
      catalogApi.listCategories(),
      catalogApi.listProducts(),
      catalogApi.listAddonGroups(),
      customersApi.list(),
    ])
      .then(
        ([
          loadedProfile,
          loadedTables,
          loadedCategories,
          loadedProducts,
          loadedGroups,
          loadedCustomers,
        ]) => {
          if (!active || requestIdRef.current !== requestId) return;
          setProfile(loadedProfile);
          setTables(loadedTables);
          setCategories(loadedCategories);
          setProducts(loadedProducts);
          setAddonGroups(loadedGroups);
          setCustomers(loadedCustomers);
          setLoadState("ready");
        },
      )
      .catch((problem: unknown) => {
        if (!active || requestIdRef.current !== requestId) return;
        setLoadError(describeError(problem));
        setLoadState("error");
      });
    return () => {
      active = false;
    };
  }, [canUse, refreshCounter, describeError]);

  const currency = profile?.currency ?? "EGP";
  const activeTables = useMemo(() => tables.filter((table) => table.active), [tables]);
  const activeCategories = useMemo(
    () => categories.filter((category) => category.active),
    [categories],
  );
  const activeProducts = useMemo(() => products.filter((product) => product.active), [products]);
  const groupMap = useMemo(
    () => new Map(addonGroups.map((group) => [group.id, group])),
    [addonGroups],
  );
  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return activeProducts.filter((product) => {
      if (categoryFilter !== "all" && product.categoryId !== categoryFilter) return false;
      if (!query) return true;
      return (
        product.name.toLowerCase().includes(query) ||
        product.description.toLowerCase().includes(query) ||
        (product.sku ?? "").toLowerCase().includes(query)
      );
    });
  }, [activeProducts, categoryFilter, search]);
  const tableGroups = useMemo(() => {
    const groups: Array<{ floorId: string; floorName: string; tables: DiningTable[] }> = [];
    for (const table of activeTables) {
      const existing = groups.find((group) => group.floorId === table.floorId);
      if (existing) existing.tables.push(table);
      else {
        groups.push({ floorId: table.floorId, floorName: table.floorName, tables: [table] });
      }
    }
    return groups;
  }, [activeTables]);

  if (!canUse) {
    return (
      <div className="min-h-screen bg-app-bg text-ink">
        <ServiceHeader serviceName={w("serviceName")} />
        <main className="mx-auto w-full max-w-[1400px] px-4 py-5 sm:px-6">
          <EmptyState
            icon={<AppIcon name="lock" className="h-5 w-5" />}
            title={w("accessDeniedTitle")}
            description={w("accessDeniedDescription")}
          />
        </main>
      </div>
    );
  }

  function productNeedsDialog(product: Product): boolean {
    if (product.variants.some((variant) => variant.active)) return true;
    return product.addonGroupIds.some((groupId) => {
      const group = groupMap.get(groupId);
      if (!group || !group.active) return false;
      return (
        group.required || group.minSelections > 0 || group.addons.some((addon) => addon.active)
      );
    });
  }

  async function refreshTables(): Promise<void> {
    try {
      setTables(await tablesApi.listTables());
    } catch {
      // Keep the current table list when a background refresh fails.
    }
  }

  async function handleSelectTable(table: DiningTable): Promise<void> {
    if (busyTableId) return;
    setBusyTableId(table.id);
    try {
      let order: Order;
      if (table.activeOrder) {
        order = await ordersApi.get(table.activeOrder.id);
        if (order.status === "held") order = await ordersApi.resume(order.id);
        if (order.status !== "open") {
          toast.error(w("tableUnavailable"));
          await refreshTables();
          return;
        }
      } else {
        order = await ordersApi.create({ orderType: "dine_in", tableId: table.id });
      }
      setActiveOrder(order);
      setSearch("");
      setCategoryFilter("all");
    } catch (problem) {
      toast.error(describeError(problem));
      await refreshTables();
    } finally {
      setBusyTableId(null);
    }
  }

  async function handleProductSelect(product: Product): Promise<void> {
    if (!activeOrder || busy) return;
    if (productNeedsDialog(product)) {
      setItemDialog({ product, item: null, displayName: product.name });
      return;
    }
    setBusy(true);
    try {
      const updated = await ordersApi.addItem(activeOrder.id, {
        productId: product.id,
        quantity: 1,
      });
      setActiveOrder(updated);
    } catch (problem) {
      toast.error(describeError(problem));
    } finally {
      setBusy(false);
    }
  }

  function handleEditItem(item: OrderItem): void {
    const product = products.find((entry) => entry.id === item.productId && entry.active) ?? null;
    const displayName = item.variantName
      ? `${item.productName} · ${item.variantName}`
      : item.productName;
    setItemDialog({ product, item, displayName });
  }

  async function handleItemSubmit(input: ItemDialogSubmit): Promise<string | null> {
    if (!activeOrder) return w("tableUnavailable");
    try {
      if (itemDialog?.item) {
        const updated = await ordersApi.updateItem(activeOrder.id, itemDialog.item.id, {
          quantity: input.quantity,
          notes: input.notes,
          ...(input.addons !== undefined ? { addons: input.addons } : {}),
        });
        setActiveOrder(updated);
        return null;
      }
      const updated = await ordersApi.addItem(activeOrder.id, {
        productId: input.productId,
        variantId: input.variantId,
        quantity: input.quantity,
        notes: input.notes,
        addons: input.addons ?? [],
      });
      setActiveOrder(updated);
      return null;
    } catch (problem) {
      return describeError(problem);
    }
  }

  async function handleItemQuantity(item: OrderItem, quantity: number): Promise<void> {
    if (!activeOrder || busy || quantity < 1 || quantity > 999) return;
    if (quantity === item.quantity) return;
    setBusy(true);
    try {
      const updated = await ordersApi.updateItem(activeOrder.id, item.id, { quantity });
      setActiveOrder(updated);
    } catch (problem) {
      toast.error(describeError(problem));
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveItem(item: OrderItem): Promise<void> {
    if (!activeOrder || busy) return;
    setBusy(true);
    try {
      const updated = await ordersApi.removeItem(activeOrder.id, item.id);
      setActiveOrder(updated);
    } catch (problem) {
      toast.error(describeError(problem));
    } finally {
      setBusy(false);
    }
  }

  async function handleCustomerChange(customerId: string | null): Promise<void> {
    if (!activeOrder || busy) return;
    setBusy(true);
    try {
      const updated = await ordersApi.update(activeOrder.id, { customerId });
      setActiveOrder(updated);
    } catch (problem) {
      toast.error(describeError(problem));
    } finally {
      setBusy(false);
    }
  }

  async function handleHold(): Promise<void> {
    if (!activeOrder || busy) return;
    setBusy(true);
    try {
      await ordersApi.hold(activeOrder.id);
      setActiveOrder(null);
      await refreshTables();
      toast.success(w("holdSuccess"));
    } catch (problem) {
      toast.error(describeError(problem));
    } finally {
      setBusy(false);
    }
  }

  async function handleCancel(): Promise<void> {
    if (!activeOrder || busy) return;
    setBusy(true);
    try {
      await ordersApi.cancel(activeOrder.id, cancelReason.trim() || undefined);
      setActiveOrder(null);
      setCancelOpen(false);
      setCancelReason("");
      await refreshTables();
      toast.success(w("cancelSuccess"));
    } catch (problem) {
      toast.error(describeError(problem));
    } finally {
      setBusy(false);
    }
  }

  function handleBackToTables(): void {
    if (busy) return;
    setActiveOrder(null);
    void refreshTables();
  }

  return (
    <div className="min-h-screen bg-app-bg text-ink">
      <ServiceHeader serviceName={w("serviceName")} />
      <main className="mx-auto w-full max-w-[1400px] space-y-5 px-4 py-5 sm:px-6">
        {loadState === "loading" ? (
          <Card>
            <CardContent className="p-6 text-sm text-muted">{w("loading")}</CardContent>
          </Card>
        ) : loadState === "error" ? (
          <div className="space-y-3">
            <Alert variant="error">{loadError ?? w("loadError")}</Alert>
            <Button
              variant="secondary"
              onClick={() => {
                setLoadState("loading");
                setLoadError(null);
                setRefreshCounter((value) => value + 1);
              }}
            >
              {w("retry")}
            </Button>
          </div>
        ) : !activeOrder ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-2xl font-black tracking-tight text-ink">{w("tablesTitle")}</h1>
                <p className="mt-1.5 text-sm leading-6 text-muted">{w("tablesDescription")}</p>
              </div>
              <Button
                variant="secondary"
                onClick={() => {
                  setLoadError(null);
                  setRefreshCounter((value) => value + 1);
                }}
              >
                <AppIcon name="rotate-ccw" />
                {w("refresh")}
              </Button>
            </div>

            {activeTables.length === 0 ? (
              <EmptyState
                icon={<AppIcon name="boxes" className="h-5 w-5" />}
                title={w("noTablesTitle")}
                description={w("noTablesDescription")}
              />
            ) : (
              <div className="space-y-5">
                {tableGroups.map((group) => (
                  <section key={group.floorId} className="space-y-3">
                    <h2 className="text-lg font-extrabold text-ink">{group.floorName}</h2>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                      {group.tables.map((table) => (
                        <button
                          key={table.id}
                          type="button"
                          disabled={busyTableId !== null}
                          onClick={() => void handleSelectTable(table)}
                          className="flex min-h-24 flex-col gap-2 rounded-2xl border border-line bg-surface p-4 text-start shadow-brand-card transition-colors hover:border-line-strong hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-base font-extrabold text-ink">{table.name}</span>
                            <TableStatusBadge status={table.status} />
                          </div>
                          <span className="text-xs text-muted">
                            {w("seatsCount", { count: table.seats })}
                          </span>
                          {table.activeOrder ? (
                            <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                              <span className="text-sm font-semibold text-ink">
                                {w("orderLabel", { number: table.activeOrder.orderNumber })}
                              </span>
                              <OrderStatusBadge status={table.activeOrder.status} />
                            </div>
                          ) : (
                            <span className="mt-auto pt-1 text-xs font-semibold text-link">
                              {tablesT("startOrder")}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_420px]">
            <section className="space-y-4">
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 start-3 flex items-center text-muted">
                  <AppIcon name="search" />
                </span>
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={pos("searchPlaceholder")}
                  aria-label={pos("searchPlaceholder")}
                  className="ps-10"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={categoryFilter === "all"}
                  className={chipClass(categoryFilter === "all")}
                  onClick={() => setCategoryFilter("all")}
                >
                  {pos("allCategories")}
                </button>
                {activeCategories.map((category) => (
                  <button
                    key={category.id}
                    type="button"
                    aria-pressed={categoryFilter === category.id}
                    className={chipClass(categoryFilter === category.id)}
                    onClick={() => setCategoryFilter(category.id)}
                  >
                    {category.name}
                  </button>
                ))}
              </div>

              {filteredProducts.length === 0 ? (
                <EmptyState
                  icon={<AppIcon name="tags" className="h-5 w-5" />}
                  title={pos("noProducts")}
                  description={pos("noProductsHint")}
                />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {filteredProducts.map((product) => (
                    <button
                      key={product.id}
                      type="button"
                      disabled={busy}
                      onClick={() => void handleProductSelect(product)}
                      className="flex min-h-11 flex-col overflow-hidden rounded-2xl border border-line bg-surface text-start shadow-brand-card transition-colors hover:border-line-strong disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <div className="relative aspect-[4/3] w-full overflow-hidden bg-surface-2">
                        {product.imageUrl ? (
                          <Image
                            src={product.imageUrl}
                            alt=""
                            fill
                            unoptimized
                            sizes="(max-width: 640px) 50vw, 240px"
                            className="object-cover"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-accent-soft-ink">
                            <AppIcon name="tags" className="h-8 w-8" />
                          </div>
                        )}
                      </div>
                      <div className="flex flex-1 flex-col gap-1 p-3">
                        <p className="line-clamp-1 text-sm font-extrabold text-ink">
                          {product.name}
                        </p>
                        {product.description ? (
                          <p className="line-clamp-2 text-xs leading-5 text-muted">
                            {product.description}
                          </p>
                        ) : null}
                        <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                          <Money
                            amount={product.priceMinor / 100}
                            currency={currency}
                            className="text-sm font-bold text-ink"
                          />
                          {productNeedsDialog(product) ? (
                            <span aria-hidden="true" className="text-muted">
                              <AppIcon name="pencil" className="h-3.5 w-3.5" />
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <aside className="lg:sticky lg:top-20 lg:self-start">
              <WaiterOrderPanel
                key={activeOrder.id}
                order={activeOrder}
                currency={currency}
                busy={busy}
                customers={customers}
                onBack={handleBackToTables}
                onCustomerChange={(customerId) => void handleCustomerChange(customerId)}
                onIncrement={(item) => void handleItemQuantity(item, item.quantity + 1)}
                onDecrement={(item) => void handleItemQuantity(item, item.quantity - 1)}
                onEditItem={handleEditItem}
                onRemoveItem={(item) => void handleRemoveItem(item)}
                onHold={() => void handleHold()}
                onCancel={() => setCancelOpen(true)}
              />
            </aside>
          </div>
        )}
      </main>

      {itemDialog ? (
        <ItemDialog
          product={itemDialog.product}
          item={itemDialog.item}
          displayName={itemDialog.displayName}
          addonGroups={addonGroups}
          currency={currency}
          onClose={() => setItemDialog(null)}
          onSubmit={handleItemSubmit}
        />
      ) : null}

      <Dialog
        open={cancelOpen}
        onOpenChange={(next) => {
          if (!next && !busy) {
            setCancelOpen(false);
            setCancelReason("");
          }
        }}
      >
        <DialogContent closeLabel={common("close")}>
          <DialogHeader>
            <DialogTitle>{w("cancelDialogTitle")}</DialogTitle>
            <DialogDescription>{w("cancelDialogDescription")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="waiter-cancel-reason">{w("cancelReason")}</Label>
            <Input
              id="waiter-cancel-reason"
              maxLength={200}
              value={cancelReason}
              disabled={busy}
              onChange={(event) => setCancelReason(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => {
                setCancelOpen(false);
                setCancelReason("");
              }}
            >
              {w("keepOrder")}
            </Button>
            <Button variant="danger" disabled={busy} onClick={() => void handleCancel()}>
              {w("confirmCancel")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
