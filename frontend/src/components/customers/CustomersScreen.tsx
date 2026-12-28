"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "use-intl";
import { CustomerDetailDialog } from "@/components/customers/CustomerDetailDialog";
import {
  CouponDialog,
  CustomerDialog,
  type CustomerFormValues,
} from "@/components/customers/CustomerDialogs";
import { Alert } from "@/components/ui/alert";
import { AppIcon } from "@/components/ui/app-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Money } from "@/components/ui/money";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toaster";
import { basisPointsToPercentInput } from "@/lib/amount";
import { useAuth } from "@/lib/auth-store";
import { couponsApi, type Coupon, type CouponInput } from "@/lib/coupons-api";
import { customersApi, type Customer } from "@/lib/customers-api";
import { storeApi, type StoreProfile } from "@/lib/store-api";
import { useOrderErrorMessage } from "@/lib/use-order-error";

type CustomerStatusFilter = "all" | "active" | "inactive";

interface CustomerDialogState {
  customer: Customer | null;
}

interface CouponDialogState {
  coupon: Coupon | null;
}

export function CustomersScreen() {
  const t = useTranslations("customersPage");
  const auth = useAuth();
  const describeError = useOrderErrorMessage();
  const canView = auth.permissions.includes("customers.view");
  const canManageCustomers = auth.permissions.includes("customers.manage");
  const canManageCoupons = auth.permissions.includes("coupons.manage");

  const [profile, setProfile] = useState<StoreProfile | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshCounter, setRefreshCounter] = useState(0);
  const requestIdRef = useRef("");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [tab, setTab] = useState<"customers" | "coupons">("customers");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<CustomerStatusFilter>("all");
  const [customerDialog, setCustomerDialog] = useState<CustomerDialogState | null>(null);
  const [couponDialog, setCouponDialog] = useState<CouponDialogState | null>(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);

  useEffect(() => {
    if (!canView) return;
    let active = true;
    const requestId = `customers:${refreshCounter}`;
    requestIdRef.current = requestId;
    Promise.all([storeApi.getProfile(), customersApi.list(), couponsApi.list()])
      .then(([loadedProfile, loadedCustomers, loadedCoupons]) => {
        if (!active || requestIdRef.current !== requestId) return;
        setProfile(loadedProfile);
        setCustomers(loadedCustomers);
        setCoupons(loadedCoupons);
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

  const filteredCustomers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return customers.filter((customer) => {
      if (statusFilter === "active" && !customer.active) return false;
      if (statusFilter === "inactive" && customer.active) return false;
      if (!query) return true;
      return (
        customer.name.toLowerCase().includes(query) ||
        customer.phone.toLowerCase().includes(query) ||
        customer.email.toLowerCase().includes(query)
      );
    });
  }, [customers, search, statusFilter]);

  if (!canView) {
    return (
      <EmptyState
        icon={<AppIcon name="lock" className="h-5 w-5" />}
        title={t("accessDeniedTitle")}
        description={t("accessDeniedDescription")}
      />
    );
  }

  const currency = profile?.currency ?? "EGP";

  function refresh(): void {
    setLoadState((previous) => (previous === "error" ? "loading" : previous));
    setLoadError(null);
    setRefreshCounter((value) => value + 1);
  }

  async function handleCustomerSubmit(values: CustomerFormValues): Promise<string | null> {
    try {
      if (customerDialog?.customer) {
        await customersApi.update(customerDialog.customer.id, values);
        toast.success(t("customerUpdated"));
      } else {
        await customersApi.create(values);
        toast.success(t("customerCreated"));
      }
      setRefreshCounter((value) => value + 1);
      return null;
    } catch (problem) {
      return describeError(problem);
    }
  }

  async function handleCouponSubmit(input: CouponInput): Promise<string | null> {
    try {
      if (couponDialog?.coupon) {
        await couponsApi.update(couponDialog.coupon.id, input);
        toast.success(t("couponUpdated"));
      } else {
        await couponsApi.create(input);
        toast.success(t("couponCreated"));
      }
      setRefreshCounter((value) => value + 1);
      return null;
    } catch (problem) {
      return describeError(problem);
    }
  }

  async function handleDeleteCustomer(customer: Customer): Promise<void> {
    if (!window.confirm(t("deleteCustomerConfirm"))) return;
    try {
      await customersApi.remove(customer.id);
      toast.success(t("customerDeleted"));
      setRefreshCounter((value) => value + 1);
    } catch (problem) {
      toast.error(describeError(problem));
    }
  }

  async function handleDeleteCoupon(coupon: Coupon): Promise<void> {
    if (!window.confirm(t("deleteCouponConfirm"))) return;
    try {
      await couponsApi.remove(coupon.id);
      toast.success(t("couponDeleted"));
      setRefreshCounter((value) => value + 1);
    } catch (problem) {
      toast.error(describeError(problem));
    }
  }

  function couponDiscountLabel(coupon: Coupon) {
    if (coupon.adjustment.type === "fixed") {
      return (
        <Money
          amount={coupon.adjustment.amountMinor / 100}
          currency={currency}
          className="font-semibold text-ink"
        />
      );
    }
    return (
      <span dir="ltr" className="font-semibold tabular-nums text-ink">
        {basisPointsToPercentInput(coupon.adjustment.basisPoints)}%
      </span>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black tracking-tight text-ink">{t("title")}</h2>
          <p className="mt-1.5 text-sm leading-6 text-muted">{t("description")}</p>
        </div>
        <Button variant="secondary" onClick={refresh} disabled={loadState === "loading"}>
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
        <Tabs value={tab} onValueChange={(value) => setTab(value as "customers" | "coupons")}>
          <TabsList>
            <TabsTrigger value="customers">{t("tabs.customers")}</TabsTrigger>
            <TabsTrigger value="coupons">{t("tabs.coupons")}</TabsTrigger>
          </TabsList>

          <TabsContent value="customers" className="space-y-4">
            {!canManageCustomers ? <Alert variant="info">{t("readOnlyHint")}</Alert> : null}

            <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-line bg-surface p-4 shadow-brand-card">
              <div className="relative min-w-56 flex-1">
                <Label htmlFor="customer-search" className="sr-only">
                  {t("searchPlaceholder")}
                </Label>
                <span className="pointer-events-none absolute inset-y-0 start-3 flex items-center text-muted">
                  <AppIcon name="search" />
                </span>
                <Input
                  id="customer-search"
                  value={search}
                  placeholder={t("searchPlaceholder")}
                  className="ps-10"
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
              <div className="w-44">
                <Label htmlFor="customer-status-filter" className="sr-only">
                  {t("columns.status")}
                </Label>
                <Select
                  value={statusFilter}
                  onValueChange={(value) => setStatusFilter(value as CustomerStatusFilter)}
                >
                  <SelectTrigger id="customer-status-filter">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("allStatuses")}</SelectItem>
                    <SelectItem value="active">{t("active")}</SelectItem>
                    <SelectItem value="inactive">{t("inactive")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {canManageCustomers ? (
                <Button onClick={() => setCustomerDialog({ customer: null })}>
                  <AppIcon name="plus" />
                  {t("addCustomer")}
                </Button>
              ) : null}
            </div>

            {filteredCustomers.length === 0 ? (
              <EmptyState
                icon={<AppIcon name="users" className="h-5 w-5" />}
                title={t("emptyTitle")}
                description={t("emptyDescription")}
                action={
                  canManageCustomers && customers.length === 0 ? (
                    <Button onClick={() => setCustomerDialog({ customer: null })}>
                      <AppIcon name="plus" />
                      {t("addCustomer")}
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("columns.customer")}</TableHead>
                    <TableHead>{t("columns.phone")}</TableHead>
                    <TableHead>{t("columns.points")}</TableHead>
                    <TableHead>{t("columns.orders")}</TableHead>
                    <TableHead>{t("columns.status")}</TableHead>
                    <TableHead>{t("columns.actions")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredCustomers.map((customer) => (
                    <TableRow key={customer.id}>
                      <TableCell>
                        <div className="font-bold text-ink">{customer.name}</div>
                        {customer.email ? (
                          <div className="text-xs text-muted" dir="ltr">
                            {customer.email}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell dir="ltr" className="whitespace-nowrap text-sm">
                        {customer.phone}
                      </TableCell>
                      <TableCell className="font-bold tabular-nums text-ink">
                        {customer.loyaltyPoints}
                      </TableCell>
                      <TableCell>
                        <div className="text-sm text-ink">
                          {t("ordersCount", { count: customer.completedOrdersCount })}
                        </div>
                        <Money
                          amount={customer.totalSpentMinor / 100}
                          currency={currency}
                          className="text-xs text-muted"
                        />
                      </TableCell>
                      <TableCell>
                        <Badge variant={customer.active ? "success" : "neutral"}>
                          {customer.active ? t("active") : t("inactive")}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setSelectedCustomerId(customer.id)}
                          >
                            {t("view")}
                          </Button>
                          {canManageCustomers ? (
                            <>
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => setCustomerDialog({ customer })}
                              >
                                {t("edit")}
                              </Button>
                              <Button
                                variant="secondary"
                                size="sm"
                                className="text-danger hover:bg-danger/10 hover:text-danger"
                                onClick={() => void handleDeleteCustomer(customer)}
                              >
                                {t("delete")}
                              </Button>
                            </>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </TabsContent>

          <TabsContent value="coupons" className="space-y-4">
            {!canManageCoupons ? <Alert variant="info">{t("couponReadOnlyHint")}</Alert> : null}

            {coupons.length > 0 && canManageCoupons ? (
              <div className="flex justify-end">
                <Button onClick={() => setCouponDialog({ coupon: null })}>
                  <AppIcon name="plus" />
                  {t("addCoupon")}
                </Button>
              </div>
            ) : null}

            {coupons.length === 0 ? (
              <EmptyState
                icon={<AppIcon name="receipt" className="h-5 w-5" />}
                title={t("couponEmptyTitle")}
                description={t("couponEmptyDescription")}
                action={
                  canManageCoupons ? (
                    <Button onClick={() => setCouponDialog({ coupon: null })}>
                      <AppIcon name="plus" />
                      {t("addCoupon")}
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("couponColumns.code")}</TableHead>
                    <TableHead>{t("couponColumns.discount")}</TableHead>
                    <TableHead>{t("couponColumns.minSubtotal")}</TableHead>
                    <TableHead>{t("couponColumns.uses")}</TableHead>
                    <TableHead>{t("couponColumns.status")}</TableHead>
                    {canManageCoupons ? <TableHead>{t("couponColumns.actions")}</TableHead> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {coupons.map((coupon) => (
                    <TableRow key={coupon.id}>
                      <TableCell>
                        <Badge variant="brand" dir="ltr">
                          {coupon.code}
                        </Badge>
                      </TableCell>
                      <TableCell>{couponDiscountLabel(coupon)}</TableCell>
                      <TableCell>
                        <Money
                          amount={coupon.minSubtotalMinor / 100}
                          currency={currency}
                          className="text-sm text-ink"
                        />
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm text-muted tabular-nums">
                        <span dir="ltr">
                          {coupon.maxUses !== null
                            ? t("usesLimited", { used: coupon.uses, max: coupon.maxUses })
                            : t("usesUnlimited", { used: coupon.uses })}
                        </span>
                      </TableCell>
                      <TableCell>
                        <Badge variant={coupon.active ? "success" : "neutral"}>
                          {coupon.active ? t("active") : t("inactive")}
                        </Badge>
                      </TableCell>
                      {canManageCoupons ? (
                        <TableCell>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => setCouponDialog({ coupon })}
                            >
                              {t("edit")}
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              className="text-danger hover:bg-danger/10 hover:text-danger"
                              onClick={() => void handleDeleteCoupon(coupon)}
                            >
                              {t("delete")}
                            </Button>
                          </div>
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </TabsContent>
        </Tabs>
      )}

      {customerDialog ? (
        <CustomerDialog
          customer={customerDialog.customer}
          onClose={() => setCustomerDialog(null)}
          onSubmit={handleCustomerSubmit}
        />
      ) : null}

      {couponDialog ? (
        <CouponDialog
          coupon={couponDialog.coupon}
          onClose={() => setCouponDialog(null)}
          onSubmit={handleCouponSubmit}
        />
      ) : null}

      {selectedCustomerId ? (
        <CustomerDetailDialog
          customerId={selectedCustomerId}
          currency={currency}
          canManage={canManageCustomers}
          onClose={() => setSelectedCustomerId(null)}
          onChanged={() => setRefreshCounter((value) => value + 1)}
        />
      ) : null}
    </div>
  );
}
