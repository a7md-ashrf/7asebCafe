"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "use-intl";
import { AppIcon } from "@/components/ui/app-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import type { Supplier } from "@/lib/inventory-api";

type SupplierFilter = "all" | "active" | "inactive";

interface SuppliersPanelProps {
  suppliers: Supplier[];
  canManage: boolean;
  onAdd: () => void;
  onEdit: (supplier: Supplier) => void;
  onDelete: (supplier: Supplier) => void;
}

export function SuppliersPanel({
  suppliers,
  canManage,
  onAdd,
  onEdit,
  onDelete,
}: SuppliersPanelProps) {
  const t = useTranslations("inventoryPage");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<SupplierFilter>("all");

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return suppliers.filter((supplier) => {
      if (statusFilter === "active" && !supplier.active) return false;
      if (statusFilter === "inactive" && supplier.active) return false;
      if (!query) return true;
      return (
        supplier.name.toLowerCase().includes(query) ||
        supplier.contactName.toLowerCase().includes(query) ||
        supplier.phone.toLowerCase().includes(query) ||
        supplier.email.toLowerCase().includes(query)
      );
    });
  }, [suppliers, search, statusFilter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-line bg-surface p-4 shadow-brand-card">
        <div className="relative min-w-56 flex-1">
          <Label htmlFor="inventory-supplier-search" className="sr-only">
            {t("suppliers.searchPlaceholder")}
          </Label>
          <span className="pointer-events-none absolute inset-y-0 start-3 flex items-center text-muted">
            <AppIcon name="search" />
          </span>
          <Input
            id="inventory-supplier-search"
            value={search}
            placeholder={t("suppliers.searchPlaceholder")}
            className="ps-10"
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="w-44">
          <Label htmlFor="inventory-supplier-status" className="sr-only">
            {t("suppliers.statusFilterLabel")}
          </Label>
          <Select
            value={statusFilter}
            onValueChange={(value) => setStatusFilter(value as SupplierFilter)}
          >
            <SelectTrigger id="inventory-supplier-status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("suppliers.allStatuses")}</SelectItem>
              <SelectItem value="active">{t("suppliers.active")}</SelectItem>
              <SelectItem value="inactive">{t("suppliers.inactive")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {canManage ? (
          <Button onClick={onAdd}>
            <AppIcon name="plus" />
            {t("suppliers.add")}
          </Button>
        ) : null}
      </div>

      {suppliers.length === 0 ? (
        <EmptyState
          icon={<AppIcon name="boxes" className="h-5 w-5" />}
          title={t("suppliers.emptyTitle")}
          description={t("suppliers.emptyDescription")}
          action={
            canManage ? (
              <Button onClick={onAdd}>
                <AppIcon name="plus" />
                {t("suppliers.add")}
              </Button>
            ) : undefined
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<AppIcon name="search" className="h-5 w-5" />}
          title={t("suppliers.noMatches")}
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("suppliers.columns.supplier")}</TableHead>
              <TableHead>{t("suppliers.columns.contact")}</TableHead>
              <TableHead>{t("suppliers.columns.items")}</TableHead>
              <TableHead>{t("suppliers.columns.status")}</TableHead>
              {canManage ? <TableHead>{t("suppliers.columns.actions")}</TableHead> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((supplier) => (
              <TableRow key={supplier.id}>
                <TableCell>
                  <div className="font-bold text-ink">{supplier.name}</div>
                  {supplier.notes ? (
                    <div className="text-xs text-muted">{supplier.notes}</div>
                  ) : null}
                </TableCell>
                <TableCell>
                  <div className="space-y-0.5 text-sm">
                    {supplier.contactName ? (
                      <div className="font-semibold text-ink">{supplier.contactName}</div>
                    ) : null}
                    {supplier.phone ? (
                      <div dir="ltr" className="text-muted">
                        {supplier.phone}
                      </div>
                    ) : null}
                    {supplier.email ? (
                      <div dir="ltr" className="text-muted">
                        {supplier.email}
                      </div>
                    ) : null}
                    {!supplier.contactName && !supplier.phone && !supplier.email ? (
                      <span className="text-muted">—</span>
                    ) : null}
                  </div>
                </TableCell>
                <TableCell className="whitespace-nowrap text-sm text-muted tabular-nums">
                  {t("suppliers.itemsCount", { count: supplier.itemsCount })}
                </TableCell>
                <TableCell>
                  <Badge variant={supplier.active ? "success" : "neutral"}>
                    {supplier.active ? t("suppliers.active") : t("suppliers.inactive")}
                  </Badge>
                </TableCell>
                {canManage ? (
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="secondary" size="sm" onClick={() => onEdit(supplier)}>
                        {t("suppliers.edit")}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        className="text-danger hover:bg-danger/10 hover:text-danger"
                        onClick={() => onDelete(supplier)}
                      >
                        {t("suppliers.delete")}
                      </Button>
                    </div>
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
