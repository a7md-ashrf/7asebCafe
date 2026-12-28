"use client";

import { useTranslations } from "use-intl";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import type { InventoryMovementType, InventoryStockStatus } from "@/lib/inventory-api";
import { cn } from "@/lib/utils";

const STOCK_VARIANT: Record<InventoryStockStatus, NonNullable<BadgeProps["variant"]>> = {
  ok: "success",
  low: "warning",
  out: "danger",
};

const MOVEMENT_VARIANT: Record<InventoryMovementType, NonNullable<BadgeProps["variant"]>> = {
  opening: "brand",
  purchase: "success",
  adjustment: "warning",
  waste: "danger",
  usage: "neutral",
};

export function StockStatusBadge({
  status,
  className,
}: {
  status: InventoryStockStatus;
  className?: string;
}) {
  const t = useTranslations("inventoryPage.statuses");
  return (
    <Badge variant={STOCK_VARIANT[status]} className={cn(className)}>
      {t(status)}
    </Badge>
  );
}

export function MovementTypeBadge({
  type,
  className,
}: {
  type: InventoryMovementType;
  className?: string;
}) {
  const t = useTranslations("inventoryPage.movementTypes");
  return (
    <Badge variant={MOVEMENT_VARIANT[type]} className={cn(className)}>
      {t(type)}
    </Badge>
  );
}
