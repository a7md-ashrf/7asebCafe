"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "use-intl";
import { MovementTypeBadge } from "@/components/inventory/InventoryBadges";
import { Alert } from "@/components/ui/alert";
import { AppIcon } from "@/components/ui/app-icon";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Label } from "@/components/ui/label";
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
import {
  INVENTORY_MOVEMENT_TYPES,
  type InventoryMovement,
  type InventoryMovementType,
} from "@/lib/inventory-api";
import { formatSignedQuantityMilli } from "@/lib/inventory-format";

type TypeFilter = "all" | InventoryMovementType;

interface MovementsPanelProps {
  movements: InventoryMovement[];
  state: "loading" | "ready" | "error";
  error: string | null;
  onReload: () => void;
}

function localizedNote(
  movement: InventoryMovement,
  formatOrderNote: (number: number) => string,
): string {
  if (movement.movementType === "usage") {
    const match = /^Order #(\d+)$/.exec(movement.note);
    if (match) return formatOrderNote(Number(match[1]));
  }
  return movement.note || "—";
}

export function MovementsPanel({ movements, state, error, onReload }: MovementsPanelProps) {
  const t = useTranslations("inventoryPage");
  const locale = useLocale();
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");

  const filtered = useMemo(
    () =>
      typeFilter === "all"
        ? movements
        : movements.filter((movement) => movement.movementType === typeFilter),
    [movements, typeFilter],
  );

  if (state === "loading" && movements.length === 0) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-muted">{t("movements.loading")}</CardContent>
      </Card>
    );
  }

  if (state === "error" && movements.length === 0) {
    return (
      <div className="space-y-3">
        <Alert variant="error">{error ?? t("loadError")}</Alert>
        <Button variant="secondary" onClick={onReload}>
          {t("retry")}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error ? <Alert variant="error">{error}</Alert> : null}
      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-line bg-surface p-4 shadow-brand-card">
        <div className="w-56">
          <Label htmlFor="inventory-movement-type" className="sr-only">
            {t("movements.typeFilterLabel")}
          </Label>
          <Select value={typeFilter} onValueChange={(value) => setTypeFilter(value as TypeFilter)}>
            <SelectTrigger id="inventory-movement-type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("movements.allTypes")}</SelectItem>
              {INVENTORY_MOVEMENT_TYPES.map((type) => (
                <SelectItem key={type} value={type}>
                  {t(`movementTypes.${type}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      {filtered.length === 0 ? (
        <EmptyState
          icon={<AppIcon name="activity" className="h-5 w-5" />}
          title={t("movements.emptyTitle")}
          description={t("movements.emptyDescription")}
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("movements.columns.date")}</TableHead>
              <TableHead>{t("movements.columns.item")}</TableHead>
              <TableHead>{t("movements.columns.type")}</TableHead>
              <TableHead>{t("movements.columns.quantity")}</TableHead>
              <TableHead>{t("movements.columns.note")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((movement) => (
              <TableRow key={movement.id}>
                <TableCell className="whitespace-nowrap text-sm text-muted">
                  {formatDateTime(movement.createdAt, locale)}
                </TableCell>
                <TableCell>
                  <span className="font-semibold text-ink">{movement.itemName}</span>
                </TableCell>
                <TableCell>
                  <MovementTypeBadge type={movement.movementType} />
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  <span
                    dir="ltr"
                    className={`font-bold tabular-nums ${
                      movement.quantityDeltaMilli < 0 ? "text-danger" : "text-success"
                    }`}
                  >
                    {formatSignedQuantityMilli(movement.quantityDeltaMilli)} {movement.itemUnit}
                  </span>
                </TableCell>
                <TableCell className="text-sm text-muted">
                  {localizedNote(movement, (number) => t("movements.orderNote", { number }))}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
