"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "use-intl";
import { StockStatusBadge } from "@/components/inventory/InventoryBadges";
import { AppIcon } from "@/components/ui/app-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  INVENTORY_STOCK_STATUSES,
  type InventoryItem,
  type InventoryStockStatus,
} from "@/lib/inventory-api";
import { formatQuantityMilli } from "@/lib/inventory-format";

type StockFilter = "all" | InventoryStockStatus;

interface ItemsPanelProps {
  items: InventoryItem[];
  canManage: boolean;
  onAdd: () => void;
  onEdit: (item: InventoryItem) => void;
  onDelete: (item: InventoryItem) => void;
  onMovement: (item: InventoryItem) => void;
  onHistory: (item: InventoryItem) => void;
}

export function ItemsPanel({
  items,
  canManage,
  onAdd,
  onEdit,
  onDelete,
  onMovement,
  onHistory,
}: ItemsPanelProps) {
  const t = useTranslations("inventoryPage");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StockFilter>("all");

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter !== "all" && item.stockStatus !== statusFilter) return false;
      if (!query) return true;
      return (
        item.name.toLowerCase().includes(query) ||
        item.unit.toLowerCase().includes(query) ||
        (item.supplierName?.toLowerCase().includes(query) ?? false)
      );
    });
  }, [items, search, statusFilter]);

  const activeCount = items.filter((item) => item.active).length;
  const lowCount = items.filter((item) => item.stockStatus === "low").length;
  const outCount = items.filter((item) => item.stockStatus === "out").length;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold text-muted">{t("summary.activeItems")}</p>
            <p className="mt-1.5 text-2xl font-black tabular-nums text-ink">{activeCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold text-muted">{t("summary.lowStock")}</p>
            <p className="mt-1.5 text-2xl font-black tabular-nums text-warning">{lowCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold text-muted">{t("summary.outOfStock")}</p>
            <p className="mt-1.5 text-2xl font-black tabular-nums text-danger">{outCount}</p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-line bg-surface p-4 shadow-brand-card">
        <div className="relative min-w-56 flex-1">
          <Label htmlFor="inventory-item-search" className="sr-only">
            {t("items.searchPlaceholder")}
          </Label>
          <span className="pointer-events-none absolute inset-y-0 start-3 flex items-center text-muted">
            <AppIcon name="search" />
          </span>
          <Input
            id="inventory-item-search"
            value={search}
            placeholder={t("items.searchPlaceholder")}
            className="ps-10"
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="w-44">
          <Label htmlFor="inventory-item-status" className="sr-only">
            {t("items.statusFilterLabel")}
          </Label>
          <Select
            value={statusFilter}
            onValueChange={(value) => setStatusFilter(value as StockFilter)}
          >
            <SelectTrigger id="inventory-item-status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("items.allStatuses")}</SelectItem>
              {INVENTORY_STOCK_STATUSES.map((status) => (
                <SelectItem key={status} value={status}>
                  {t(`statuses.${status}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {canManage ? (
          <Button onClick={onAdd}>
            <AppIcon name="plus" />
            {t("items.add")}
          </Button>
        ) : null}
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={<AppIcon name="package" className="h-5 w-5" />}
          title={t("items.emptyTitle")}
          description={t("items.emptyDescription")}
          action={
            canManage ? (
              <Button onClick={onAdd}>
                <AppIcon name="plus" />
                {t("items.add")}
              </Button>
            ) : undefined
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<AppIcon name="search" className="h-5 w-5" />}
          title={t("items.noMatches")}
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("items.columns.item")}</TableHead>
              <TableHead>{t("items.columns.supplier")}</TableHead>
              <TableHead>{t("items.columns.stock")}</TableHead>
              <TableHead>{t("items.columns.reorder")}</TableHead>
              <TableHead>{t("items.columns.status")}</TableHead>
              <TableHead>{t("items.columns.actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((item) => (
              <TableRow key={item.id}>
                <TableCell>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-ink">{item.name}</span>
                    {!item.active ? <Badge variant="neutral">{t("items.inactive")}</Badge> : null}
                  </div>
                </TableCell>
                <TableCell className="text-sm text-muted">
                  {item.supplierName ?? t("items.noSupplier")}
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  <span
                    dir="ltr"
                    className={`font-bold tabular-nums ${
                      item.stockMilli < 0 ? "text-danger" : "text-ink"
                    }`}
                  >
                    {formatQuantityMilli(item.stockMilli)}
                  </span>{" "}
                  <span className="text-xs text-muted">{item.unit}</span>
                </TableCell>
                <TableCell className="whitespace-nowrap text-sm text-muted">
                  {item.reorderLevelMilli > 0 ? (
                    <>
                      <span dir="ltr" className="tabular-nums">
                        {formatQuantityMilli(item.reorderLevelMilli)}
                      </span>{" "}
                      {item.unit}
                    </>
                  ) : (
                    "—"
                  )}
                </TableCell>
                <TableCell>
                  <StockStatusBadge status={item.stockStatus} />
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" size="sm" onClick={() => onHistory(item)}>
                      {t("items.history")}
                    </Button>
                    {canManage ? (
                      <>
                        <Button variant="secondary" size="sm" onClick={() => onMovement(item)}>
                          {t("items.movement")}
                        </Button>
                        <Button variant="secondary" size="sm" onClick={() => onEdit(item)}>
                          {t("items.edit")}
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          className="text-danger hover:bg-danger/10 hover:text-danger"
                          onClick={() => onDelete(item)}
                        >
                          {t("items.delete")}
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
    </div>
  );
}
