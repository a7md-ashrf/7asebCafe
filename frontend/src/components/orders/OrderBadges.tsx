"use client";

import { useTranslations } from "use-intl";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import type { KitchenItemStatus, OrderStatus, PaymentStatus } from "@/lib/orders-api";
import type { TableStatus } from "@/lib/tables-api";
import { cn } from "@/lib/utils";

const ORDER_STATUS_VARIANT: Record<OrderStatus, NonNullable<BadgeProps["variant"]>> = {
  open: "brand",
  held: "warning",
  completed: "success",
  cancelled: "danger",
};

const PAYMENT_STATUS_VARIANT: Record<PaymentStatus, NonNullable<BadgeProps["variant"]>> = {
  unpaid: "neutral",
  partial: "warning",
  paid: "success",
  partially_refunded: "warning",
  refunded: "danger",
};

const KITCHEN_STATUS_VARIANT: Record<KitchenItemStatus, NonNullable<BadgeProps["variant"]>> = {
  pending: "neutral",
  preparing: "warning",
  ready: "success",
  served: "outline",
};

const TABLE_STATUS_VARIANT: Record<TableStatus, NonNullable<BadgeProps["variant"]>> = {
  available: "success",
  occupied: "warning",
  inactive: "neutral",
};

export function OrderStatusBadge({
  status,
  className,
}: {
  status: OrderStatus;
  className?: string;
}) {
  const t = useTranslations("orderLabels.statuses");
  return (
    <Badge variant={ORDER_STATUS_VARIANT[status]} className={cn(className)}>
      {t(status)}
    </Badge>
  );
}

export function PaymentStatusBadge({
  status,
  className,
}: {
  status: PaymentStatus;
  className?: string;
}) {
  const t = useTranslations("orderLabels.paymentStatuses");
  return (
    <Badge variant={PAYMENT_STATUS_VARIANT[status]} className={cn(className)}>
      {t(status)}
    </Badge>
  );
}

export function KitchenStatusBadge({
  status,
  className,
}: {
  status: KitchenItemStatus;
  className?: string;
}) {
  const t = useTranslations("orderLabels.kitchenStatuses");
  return (
    <Badge variant={KITCHEN_STATUS_VARIANT[status]} className={cn(className)}>
      {t(status)}
    </Badge>
  );
}

export function TableStatusBadge({
  status,
  className,
}: {
  status: TableStatus;
  className?: string;
}) {
  const t = useTranslations("orderLabels.tableStatuses");
  return (
    <Badge variant={TABLE_STATUS_VARIANT[status]} className={cn(className)}>
      {t(status)}
    </Badge>
  );
}
