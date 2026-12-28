"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "use-intl";
import { AdjustmentsDialog } from "@/components/pos/AdjustmentsDialog";
import { CartPanel } from "@/components/pos/CartPanel";
import { CheckoutDialog } from "@/components/pos/CheckoutDialog";
import { ItemDialog, type ItemDialogSubmit } from "@/components/pos/ItemDialog";
import { OpenOrdersDialog } from "@/components/pos/OpenOrdersDialog";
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
import { ordersApi, type Order, type OrderItem, type OrderType } from "@/lib/orders-api";
import { paymentMethodsApi, type PaymentMethod } from "@/lib/payments-api";
import { storeApi, type StoreProfile } from "@/lib/store-api";
import { tablesApi, type DiningTable } from "@/lib/tables-api";
import { useOrderErrorMessage } from "@/lib/use-order-error";

interface ItemDialogState {
  product: Product | null;
  item: OrderItem | null;
  displayName: string;
}

const DEFAULT_ORDER_TYPE: OrderType = "takeaway";

function chipClass(active: boolean): string {
  return `min-h-11 rounded-full border px-4 text-sm font-semibold transition-colors ${
    active
      ? "border-accent bg-accent text-on-accent"
      : "border-line bg-surface text-muted hover:bg-surface-hover hover:text-ink"
  }`;
}

export function PosScreen() {
  const t = useTranslations("posPage");
  const common = useTranslations("common");
  const orderErrors = useTranslations("orderErrors");
  const auth = useAuth();
  const canUse = auth.permissions.includes("pos.access");
  const canViewTables = auth.permissions.includes("tables.view");
  const canViewCustomers = auth.permissions.includes("customers.view");
  const describeError = useOrderErrorMessage();

  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshCounter, setRefreshCounter] = useState(0);
  const requestIdRef = useRef("");

  const [profile, setProfile] = useState<StoreProfile | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [addonGroups, setAddonGroups] = useState<AddonGroup[]>([]);
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const handledOrderQueryRef = useRef(false);

  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");

  const [itemDialog, setItemDialog] = useState<ItemDialogState | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [adjustmentsOpen, setAdjustmentsOpen] = useState(false);
  const [openOrdersOpen, setOpenOrdersOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");

  useEffect(() => {
    if (!canUse) return;
    let active = true;
    const requestId = `pos-load:${refreshCounter}`;
    requestIdRef.current = requestId;

    Promise.all([
      storeApi.getProfile(),
      catalogApi.listCategories(),
      catalogApi.listProducts(),
      catalogApi.listAddonGroups(),
      paymentMethodsApi.list(),
      canViewTables ? tablesApi.listTables() : Promise.resolve([]),
      canViewCustomers ? customersApi.list() : Promise.resolve([]),
    ])
      .then(
        ([
          loadedProfile,
          loadedCategories,
          loadedProducts,
          loadedGroups,
          loadedMethods,
          loadedTables,
          loadedCustomers,
        ]) => {
          if (!active || requestIdRef.current !== requestId) return;
          setProfile(loadedProfile);
          setCategories(loadedCategories);
          setProducts(loadedProducts);
          setAddonGroups(loadedGroups);
          setMethods(loadedMethods);
          setTables(loadedTables);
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
  }, [canUse, canViewTables, canViewCustomers, refreshCounter, describeError]);

  useEffect(() => {
    if (!canUse || loadState !== "ready" || handledOrderQueryRef.current) return;
    handledOrderQueryRef.current = true;
    const orderParam = new URLSearchParams(window.location.search).get("order");
    if (!orderParam) return;
    window.history.replaceState({}, "", window.location.pathname);

    let active = true;
    ordersApi
      .get(orderParam)
      .then((order) => (order.status === "held" ? ordersApi.resume(order.id) : order))
      .then((order) => {
        if (!active) return;
        if (order.status !== "open") {
          toast.error(orderErrors("orderNotEditable"));
          return;
        }
        setActiveOrder(order);
      })
      .catch((problem: unknown) => {
        if (!active) return;
        toast.error(describeError(problem));
      });
    return () => {
      active = false;
    };
  }, [canUse, loadState, describeError, orderErrors]);

  const currency = profile?.currency ?? "EGP";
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

  async function getOrCreateOrder(): Promise<Order> {
    if (activeOrder) return activeOrder;
    const created = await ordersApi.create({ orderType: DEFAULT_ORDER_TYPE });
    setActiveOrder(created);
    return created;
  }

  async function handleProductSelect(product: Product): Promise<void> {
    if (busy) return;
    if (productNeedsDialog(product)) {
      setItemDialog({ product, item: null, displayName: product.name });
      return;
    }

    setBusy(true);
    try {
      const order = await getOrCreateOrder();
      const updated = await ordersApi.addItem(order.id, {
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
    try {
      if (itemDialog?.item) {
        if (!activeOrder) return orderErrors("generic");
        const updated = await ordersApi.updateItem(activeOrder.id, itemDialog.item.id, {
          quantity: input.quantity,
          notes: input.notes,
          ...(input.addons !== undefined ? { addons: input.addons } : {}),
        });
        setActiveOrder(updated);
        return null;
      }
      const order = await getOrCreateOrder();
      const updated = await ordersApi.addItem(order.id, {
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

  async function handleTypeChange(orderType: OrderType): Promise<void> {
    if (!activeOrder || busy || activeOrder.orderType === orderType) return;
    setBusy(true);
    try {
      const updated = await ordersApi.update(activeOrder.id, { orderType });
      setActiveOrder(updated);
    } catch (problem) {
      toast.error(describeError(problem));
    } finally {
      setBusy(false);
    }
  }

  async function handleTableChange(tableId: string | null): Promise<void> {
    if (!activeOrder || busy) return;
    setBusy(true);
    try {
      const updated = await ordersApi.update(activeOrder.id, { tableId });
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

  async function handleNotesSave(notes: string): Promise<void> {
    if (!activeOrder || busy) return;
    setBusy(true);
    try {
      const updated = await ordersApi.update(activeOrder.id, { notes });
      setActiveOrder(updated);
      toast.success(t("notesSaved"));
    } catch (problem) {
      toast.error(describeError(problem));
    } finally {
      setBusy(false);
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

  async function handleHold(): Promise<void> {
    if (!activeOrder || busy) return;
    setBusy(true);
    try {
      await ordersApi.hold(activeOrder.id);
      setActiveOrder(null);
      toast.success(t("holdSuccess"));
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
      toast.success(t("cancelSuccess"));
    } catch (problem) {
      toast.error(describeError(problem));
    } finally {
      setBusy(false);
    }
  }

  function handleCheckoutClose(): void {
    setCheckoutOpen(false);
    setActiveOrder((previous) => (previous && previous.status !== "open" ? null : previous));
  }

  function handleStartNewOrder(): void {
    setCheckoutOpen(false);
    setActiveOrder(null);
  }

  function handleOrderUpdated(updated: Order): void {
    setActiveOrder(updated);
  }

  if (!canUse) {
    return (
      <EmptyState
        icon={<AppIcon name="lock" className="h-5 w-5" />}
        title={t("accessDeniedTitle")}
        description={t("accessDeniedDescription")}
      />
    );
  }

  const netPaid = activeOrder ? activeOrder.amountPaidMinor - activeOrder.amountRefundedMinor : 0;
  const productLocked = activeOrder !== null && (activeOrder.status !== "open" || netPaid > 0);
  const productDisabled = busy || productLocked;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black tracking-tight text-ink">{t("title")}</h2>
          <p className="mt-1.5 text-sm leading-6 text-muted">{t("description")}</p>
        </div>
        <Button
          variant="secondary"
          disabled={loadState !== "ready" || busy}
          onClick={() => setOpenOrdersOpen(true)}
        >
          <AppIcon name="clipboard-list" />
          {t("openOrders")}
        </Button>
      </div>

      {loadState === "loading" ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted">{t("loading")}</CardContent>
        </Card>
      ) : loadState === "error" ? (
        <div className="space-y-3">
          <Alert variant="error">{loadError ?? t("loadError")}</Alert>
          <Button
            variant="secondary"
            onClick={() => {
              setLoadState("loading");
              setLoadError(null);
              setRefreshCounter((value) => value + 1);
            }}
          >
            {t("retry")}
          </Button>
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
                placeholder={t("searchPlaceholder")}
                aria-label={t("searchPlaceholder")}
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
                {t("allCategories")}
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
                title={t("noProducts")}
                description={t("noProductsHint")}
              />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                {filteredProducts.map((product) => (
                  <button
                    key={product.id}
                    type="button"
                    disabled={productDisabled}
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
                      <p className="line-clamp-1 text-sm font-extrabold text-ink">{product.name}</p>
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
            <CartPanel
              key={activeOrder?.id ?? "no-order"}
              order={activeOrder}
              currency={currency}
              busy={busy}
              tables={tables}
              customers={customers}
              onNewOrder={() => {
                if (!busy) setActiveOrder(null);
              }}
              onTypeChange={(type) => void handleTypeChange(type)}
              onTableChange={(tableId) => void handleTableChange(tableId)}
              onCustomerChange={(customerId) => void handleCustomerChange(customerId)}
              onNotesSave={(notes) => void handleNotesSave(notes)}
              onIncrement={(item) => void handleItemQuantity(item, item.quantity + 1)}
              onDecrement={(item) => void handleItemQuantity(item, item.quantity - 1)}
              onEditItem={handleEditItem}
              onRemoveItem={(item) => void handleRemoveItem(item)}
              onHold={() => void handleHold()}
              onCancel={() => setCancelOpen(true)}
              onAdjust={() => setAdjustmentsOpen(true)}
              onCheckout={() => setCheckoutOpen(true)}
            />
          </aside>
        </div>
      )}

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

      {checkoutOpen && activeOrder ? (
        <CheckoutDialog
          order={activeOrder}
          methods={methods}
          currency={currency}
          onClose={handleCheckoutClose}
          onOrderUpdated={handleOrderUpdated}
          onStartNewOrder={handleStartNewOrder}
        />
      ) : null}

      {adjustmentsOpen && activeOrder ? (
        <AdjustmentsDialog
          order={activeOrder}
          onClose={() => setAdjustmentsOpen(false)}
          onSaved={handleOrderUpdated}
        />
      ) : null}

      {openOrdersOpen ? (
        <OpenOrdersDialog
          currency={currency}
          onClose={() => setOpenOrdersOpen(false)}
          onSelect={(order) => {
            setActiveOrder(order);
            setOpenOrdersOpen(false);
          }}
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
            <DialogTitle>{t("cancelDialogTitle")}</DialogTitle>
            <DialogDescription>{t("cancelDialogDescription")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="pos-cancel-reason">{t("cancelReason")}</Label>
            <Input
              id="pos-cancel-reason"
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
              {t("keepOrder")}
            </Button>
            <Button variant="danger" disabled={busy} onClick={() => void handleCancel()}>
              {t("confirmCancel")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
