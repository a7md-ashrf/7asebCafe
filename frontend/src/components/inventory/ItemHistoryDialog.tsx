"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "use-intl";
import { MovementTypeBadge, StockStatusBadge } from "@/components/inventory/InventoryBadges";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDateTime } from "@/lib/amount";
import { inventoryApi, type InventoryItem, type InventoryMovement } from "@/lib/inventory-api";
import { formatQuantityMilli, formatSignedQuantityMilli } from "@/lib/inventory-format";
import { useInventoryErrorMessage } from "@/lib/use-inventory-error";

interface ItemHistoryDialogProps {
  item: InventoryItem;
  onClose: () => void;
}

export function ItemHistoryDialog({ item, onClose }: ItemHistoryDialogProps) {
  const t = useTranslations("inventoryPage");
  const common = useTranslations("common");
  const locale = useLocale();
  const describeError = useInventoryErrorMessage();
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryCounter, setRetryCounter] = useState(0);
  const requestIdRef = useRef("");

  useEffect(() => {
    let active = true;
    const requestId = `history:${item.id}:${retryCounter}`;
    requestIdRef.current = requestId;
    inventoryApi
      .listMovements({ itemId: item.id, limit: 200 })
      .then((loaded) => {
        if (!active || requestIdRef.current !== requestId) return;
        setMovements(loaded);
        setState("ready");
      })
      .catch((problem: unknown) => {
        if (!active || requestIdRef.current !== requestId) return;
        setLoadError(describeError(problem));
        setState("error");
      });
    return () => {
      active = false;
    };
  }, [item.id, retryCounter, describeError]);

  function localizedNote(movement: InventoryMovement): string {
    if (movement.movementType === "usage") {
      const match = /^Order #(\d+)$/.exec(movement.note);
      if (match) return t("movements.orderNote", { number: Number(match[1]) });
    }
    return movement.note || "—";
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent closeLabel={common("close")} className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{item.name}</DialogTitle>
          <DialogDescription>{t("history.title")}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-line bg-surface-2/40 p-3">
            <p className="text-xs font-semibold text-muted">{t("history.stockNow")}</p>
            <p className="mt-1 text-lg font-black text-ink">
              <span dir="ltr" className="tabular-nums">
                {formatQuantityMilli(item.stockMilli)}
              </span>{" "}
              <span className="text-sm font-semibold text-muted">{item.unit}</span>
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface-2/40 p-3">
            <p className="text-xs font-semibold text-muted">{t("history.reorderLevel")}</p>
            <p className="mt-1 text-lg font-black text-ink">
              {item.reorderLevelMilli > 0 ? (
                <>
                  <span dir="ltr" className="tabular-nums">
                    {formatQuantityMilli(item.reorderLevelMilli)}
                  </span>{" "}
                  <span className="text-sm font-semibold text-muted">{item.unit}</span>
                </>
              ) : (
                "—"
              )}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface-2/40 p-3">
            <p className="text-xs font-semibold text-muted">{t("items.columns.status")}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <StockStatusBadge status={item.stockStatus} />
              {!item.active ? <Badge variant="neutral">{t("items.inactive")}</Badge> : null}
            </div>
          </div>
        </div>

        {state === "loading" ? (
          <p className="py-4 text-sm text-muted">{t("history.loading")}</p>
        ) : state === "error" ? (
          <div className="space-y-3">
            <Alert variant="error">{loadError ?? t("history.loadError")}</Alert>
            <Button
              variant="secondary"
              onClick={() => {
                setState("loading");
                setLoadError(null);
                setRetryCounter((value) => value + 1);
              }}
            >
              {t("retry")}
            </Button>
          </div>
        ) : movements.length === 0 ? (
          <EmptyState title={t("history.empty")} className="px-4 py-6" />
        ) : (
          <div className="max-h-72 overflow-y-auto rounded-2xl">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("history.columns.date")}</TableHead>
                  <TableHead>{t("history.columns.type")}</TableHead>
                  <TableHead>{t("history.columns.quantity")}</TableHead>
                  <TableHead>{t("history.columns.note")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {movements.map((movement) => (
                  <TableRow key={movement.id}>
                    <TableCell className="whitespace-nowrap text-sm text-muted">
                      {formatDateTime(movement.createdAt, locale)}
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
                        {formatSignedQuantityMilli(movement.quantityDeltaMilli)} {item.unit}
                      </span>
                    </TableCell>
                    <TableCell className="text-sm text-muted">{localizedNote(movement)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {common("close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
