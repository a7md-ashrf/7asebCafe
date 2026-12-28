"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "use-intl";
import { OrderStatusBadge, PaymentStatusBadge } from "@/components/orders/OrderBadges";
import { OrderDetailDialog } from "@/components/orders/OrderDetailDialog";
import { Alert } from "@/components/ui/alert";
import { AppIcon } from "@/components/ui/app-icon";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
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
import { formatDateTime } from "@/lib/amount";
import { useAuth } from "@/lib/auth-store";
import {
  ORDER_STATUSES,
  ORDER_TYPES,
  ordersApi,
  type OrderStatus,
  type OrderSummary,
  type OrderType,
} from "@/lib/orders-api";
import { storeApi, type StoreProfile } from "@/lib/store-api";
import { useOrderErrorMessage } from "@/lib/use-order-error";

type StatusFilter = "all" | OrderStatus;
type TypeFilter = "all" | OrderType;

export function OrdersScreen() {
  const t = useTranslations("ordersPage");
  const labels = useTranslations("orderLabels");
  const locale = useLocale();
  const auth = useAuth();
  const canView = auth.permissions.includes("orders.view");
  const canManage = auth.permissions.includes("orders.manage");
  const describeError = useOrderErrorMessage();

  const [profile, setProfile] = useState<StoreProfile | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [listState, setListState] = useState<"loading" | "ready" | "error">("loading");
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshCounter, setRefreshCounter] = useState(0);
  const requestIdRef = useRef("");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  useEffect(() => {
    if (!canView) return;
    let active = true;
    storeApi
      .getProfile()
      .then((loaded) => {
        if (active) setProfile(loaded);
      })
      .catch(() => {
        // The list can still render with the fallback currency code.
      });
    return () => {
      active = false;
    };
  }, [canView]);

  useEffect(() => {
    if (!canView) return;
    let active = true;
    const requestId = `${statusFilter}:${typeFilter}:${refreshCounter}`;
    requestIdRef.current = requestId;
    ordersApi
      .list({
        ...(statusFilter !== "all" ? { status: statusFilter } : {}),
        ...(typeFilter !== "all" ? { orderType: typeFilter } : {}),
      })
      .then((loaded) => {
        if (!active || requestIdRef.current !== requestId) return;
        setOrders(loaded);
        setListState("ready");
      })
      .catch((problem: unknown) => {
        if (!active || requestIdRef.current !== requestId) return;
        setLoadError(describeError(problem));
        setListState("error");
      });
    return () => {
      active = false;
    };
  }, [canView, statusFilter, typeFilter, refreshCounter, describeError]);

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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black tracking-tight text-ink">{t("title")}</h2>
          <p className="mt-1.5 text-sm leading-6 text-muted">{t("description")}</p>
        </div>
        <Button
          variant="secondary"
          disabled={listState === "loading"}
          onClick={() => {
            setListState("loading");
            setLoadError(null);
            setRefreshCounter((value) => value + 1);
          }}
        >
          <AppIcon name="rotate-ccw" />
          {t("refresh")}
        </Button>
      </div>

      <div className="rounded-2xl border border-line bg-surface p-4 shadow-brand-card">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-44 space-y-1.5">
            <Label htmlFor="orders-filter-status" className="text-xs text-muted">
              {t("columns.status")}
            </Label>
            <Select
              value={statusFilter}
              onValueChange={(value) => {
                const next = value as StatusFilter;
                if (next === statusFilter) return;
                setListState("loading");
                setLoadError(null);
                setStatusFilter(next);
              }}
            >
              <SelectTrigger id="orders-filter-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("allStatuses")}</SelectItem>
                {ORDER_STATUSES.map((status) => (
                  <SelectItem key={status} value={status}>
                    {labels(`statuses.${status}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-44 space-y-1.5">
            <Label htmlFor="orders-filter-type" className="text-xs text-muted">
              {t("columns.type")}
            </Label>
            <Select
              value={typeFilter}
              onValueChange={(value) => {
                const next = value as TypeFilter;
                if (next === typeFilter) return;
                setListState("loading");
                setLoadError(null);
                setTypeFilter(next);
              }}
            >
              <SelectTrigger id="orders-filter-type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("allTypes")}</SelectItem>
                {ORDER_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {labels(`types.${type}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {listState === "loading" ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted">{t("loading")}</CardContent>
        </Card>
      ) : listState === "error" ? (
        <div className="space-y-3">
          <Alert variant="error">{loadError ?? t("loadError")}</Alert>
          <Button
            variant="secondary"
            onClick={() => {
              setListState("loading");
              setLoadError(null);
              setRefreshCounter((value) => value + 1);
            }}
          >
            {t("retry")}
          </Button>
        </div>
      ) : orders.length === 0 ? (
        <EmptyState
          icon={<AppIcon name="clipboard-list" className="h-5 w-5" />}
          title={t("empty")}
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("columns.order")}</TableHead>
              <TableHead>{t("columns.type")}</TableHead>
              <TableHead>{t("columns.status")}</TableHead>
              <TableHead>{t("columns.payment")}</TableHead>
              <TableHead>{t("columns.items")}</TableHead>
              <TableHead>{t("columns.total")}</TableHead>
              <TableHead>{t("columns.created")}</TableHead>
              <TableHead>{t("columns.actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {orders.map((order) => (
              <TableRow key={order.id}>
                <TableCell>
                  <div className="font-extrabold text-ink">#{order.orderNumber}</div>
                  {order.tableName || order.customerName ? (
                    <div className="text-xs text-muted">
                      {[order.tableName, order.customerName].filter(Boolean).join(" · ")}
                    </div>
                  ) : null}
                </TableCell>
                <TableCell>
                  <span className="text-sm font-semibold text-ink">
                    {labels(`types.${order.orderType}`)}
                  </span>
                </TableCell>
                <TableCell>
                  <OrderStatusBadge status={order.status} />
                </TableCell>
                <TableCell>
                  <PaymentStatusBadge status={order.paymentStatus} />
                </TableCell>
                <TableCell className="whitespace-nowrap text-sm text-muted tabular-nums">
                  {t("itemsCount", { count: order.itemCount })}
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  <Money
                    amount={order.totalMinor / 100}
                    currency={currency}
                    className="font-bold text-ink"
                  />
                </TableCell>
                <TableCell className="whitespace-nowrap text-xs text-muted">
                  {formatDateTime(order.createdAt, locale)}
                </TableCell>
                <TableCell>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setSelectedOrderId(order.id)}
                  >
                    {t("view")}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {selectedOrderId ? (
        <OrderDetailDialog
          orderId={selectedOrderId}
          currency={currency}
          canManage={canManage}
          onClose={() => setSelectedOrderId(null)}
          onChanged={() => setRefreshCounter((value) => value + 1)}
        />
      ) : null}
    </div>
  );
}
