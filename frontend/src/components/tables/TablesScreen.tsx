"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "use-intl";
import { OrderStatusBadge, TableStatusBadge } from "@/components/orders/OrderBadges";
import {
  FloorDialog,
  TableDialog,
  type FloorFormValues,
  type TableFormValues,
} from "@/components/tables/TableDialogs";
import { Alert } from "@/components/ui/alert";
import { AppIcon } from "@/components/ui/app-icon";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { toast } from "@/components/ui/toaster";
import { useAuth } from "@/lib/auth-store";
import { ordersApi } from "@/lib/orders-api";
import { tablesApi, type DiningTable, type Floor } from "@/lib/tables-api";
import { useOrderErrorMessage } from "@/lib/use-order-error";

interface FloorDialogState {
  floor: Floor | null;
}

interface TableDialogState {
  table: DiningTable | null;
}

export function TablesScreen() {
  const t = useTranslations("tablesPage");
  const auth = useAuth();
  const router = useRouter();
  const describeError = useOrderErrorMessage();
  const canView = auth.permissions.includes("tables.view");
  const canManage = auth.permissions.includes("tables.manage");
  const canStartOrder = auth.permissions.includes("orders.manage");

  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshCounter, setRefreshCounter] = useState(0);
  const requestIdRef = useRef("");
  const [floors, setFloors] = useState<Floor[]>([]);
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [busyTableId, setBusyTableId] = useState<string | null>(null);
  const [floorDialog, setFloorDialog] = useState<FloorDialogState | null>(null);
  const [tableDialog, setTableDialog] = useState<TableDialogState | null>(null);

  useEffect(() => {
    if (!canView) return;
    let active = true;
    const requestId = `tables:${refreshCounter}`;
    requestIdRef.current = requestId;
    Promise.all([tablesApi.listFloors(), tablesApi.listTables()])
      .then(([loadedFloors, loadedTables]) => {
        if (!active || requestIdRef.current !== requestId) return;
        setFloors(loadedFloors);
        setTables(loadedTables);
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

  if (!canView) {
    return (
      <EmptyState
        icon={<AppIcon name="lock" className="h-5 w-5" />}
        title={t("accessDeniedTitle")}
        description={t("accessDeniedDescription")}
      />
    );
  }

  function refresh(): void {
    setLoadState((previous) => (previous === "error" ? "loading" : previous));
    setLoadError(null);
    setRefreshCounter((value) => value + 1);
  }

  async function handleFloorSubmit(values: FloorFormValues): Promise<string | null> {
    try {
      if (floorDialog?.floor) {
        await tablesApi.updateFloor(floorDialog.floor.id, values);
        toast.success(t("floorUpdated"));
      } else {
        await tablesApi.createFloor(values);
        toast.success(t("floorCreated"));
      }
      setRefreshCounter((value) => value + 1);
      return null;
    } catch (problem) {
      return describeError(problem);
    }
  }

  async function handleTableSubmit(values: TableFormValues): Promise<string | null> {
    try {
      if (tableDialog?.table) {
        await tablesApi.updateTable(tableDialog.table.id, values);
        toast.success(t("tableUpdated"));
      } else {
        await tablesApi.createTable(values);
        toast.success(t("tableCreated"));
      }
      setRefreshCounter((value) => value + 1);
      return null;
    } catch (problem) {
      return describeError(problem);
    }
  }

  async function handleDeleteFloor(floor: Floor): Promise<void> {
    if (busyTableId) return;
    if (!window.confirm(t("deleteFloorConfirm"))) return;
    setBusyTableId(floor.id);
    try {
      await tablesApi.removeFloor(floor.id);
      toast.success(t("floorDeleted"));
      setRefreshCounter((value) => value + 1);
    } catch (problem) {
      toast.error(describeError(problem));
    } finally {
      setBusyTableId(null);
    }
  }

  async function handleDeleteTable(table: DiningTable): Promise<void> {
    if (busyTableId) return;
    if (!window.confirm(t("deleteTableConfirm"))) return;
    setBusyTableId(table.id);
    try {
      await tablesApi.removeTable(table.id);
      toast.success(t("tableDeleted"));
      setRefreshCounter((value) => value + 1);
    } catch (problem) {
      toast.error(describeError(problem));
    } finally {
      setBusyTableId(null);
    }
  }

  async function handleStartOrder(table: DiningTable): Promise<void> {
    if (busyTableId) return;
    setBusyTableId(table.id);
    try {
      const order = await ordersApi.create({ orderType: "dine_in", tableId: table.id });
      router.push(`/pos?order=${encodeURIComponent(order.id)}`);
    } catch (problem) {
      toast.error(describeError(problem));
      setRefreshCounter((value) => value + 1);
    } finally {
      setBusyTableId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black tracking-tight text-ink">{t("title")}</h2>
          <p className="mt-1.5 text-sm leading-6 text-muted">{t("description")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={refresh} disabled={loadState === "loading"}>
            <AppIcon name="rotate-ccw" />
            {t("refresh")}
          </Button>
          {canManage ? (
            <>
              <Button variant="secondary" onClick={() => setFloorDialog({ floor: null })}>
                <AppIcon name="plus" />
                {t("addFloor")}
              </Button>
              <Button
                disabled={floors.length === 0}
                onClick={() => setTableDialog({ table: null })}
              >
                <AppIcon name="plus" />
                {t("addTable")}
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {!canManage ? <Alert variant="info">{t("readOnlyHint")}</Alert> : null}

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
              setRefreshCounter((value) => value + 1);
            }}
          >
            {t("retry")}
          </Button>
        </div>
      ) : floors.length === 0 ? (
        <EmptyState
          icon={<AppIcon name="boxes" className="h-5 w-5" />}
          title={t("emptyFloorsTitle")}
          description={t("emptyFloorsDescription")}
          action={
            canManage ? (
              <Button onClick={() => setFloorDialog({ floor: null })}>
                <AppIcon name="plus" />
                {t("addFloor")}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-5">
          {floors.map((floor) => {
            const floorTables = tables.filter((table) => table.floorId === floor.id);
            return (
              <section key={floor.id} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-lg font-extrabold text-ink">{floor.name}</h3>
                  {canManage ? (
                    <div className="flex items-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busyTableId !== null}
                        onClick={() => setFloorDialog({ floor })}
                      >
                        {t("edit")}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        className="text-danger hover:bg-danger/10 hover:text-danger"
                        disabled={busyTableId !== null}
                        onClick={() => void handleDeleteFloor(floor)}
                      >
                        {t("delete")}
                      </Button>
                    </div>
                  ) : null}
                </div>

                {floorTables.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-line bg-surface/60 px-4 py-6 text-center text-sm text-muted">
                    {t("emptyTables")}
                  </p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {floorTables.map((table) => (
                      <Card key={table.id} className="flex flex-col">
                        <CardContent className="flex flex-1 flex-col gap-3 p-4">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-base font-extrabold text-ink">{table.name}</p>
                              <p className="text-xs text-muted">
                                {t("seatsCount", { count: table.seats })}
                              </p>
                            </div>
                            <TableStatusBadge status={table.status} />
                          </div>

                          {table.activeOrder ? (
                            <div className="flex flex-wrap items-center gap-2 text-sm">
                              <span className="font-semibold text-ink">
                                {t("orderLabel", { number: table.activeOrder.orderNumber })}
                              </span>
                              <OrderStatusBadge status={table.activeOrder.status} />
                            </div>
                          ) : null}

                          <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                            {table.active && table.activeOrder ? (
                              <Button
                                size="sm"
                                onClick={() =>
                                  router.push(
                                    `/pos?order=${encodeURIComponent(table.activeOrder!.id)}`,
                                  )
                                }
                                disabled={busyTableId !== null}
                              >
                                {t("openOrder")}
                              </Button>
                            ) : null}
                            {table.active && !table.activeOrder && canStartOrder ? (
                              <Button
                                size="sm"
                                onClick={() => void handleStartOrder(table)}
                                disabled={busyTableId !== null}
                              >
                                {t("startOrder")}
                              </Button>
                            ) : null}
                            {canManage ? (
                              <>
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  disabled={busyTableId !== null}
                                  onClick={() => setTableDialog({ table })}
                                >
                                  {t("edit")}
                                </Button>
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  className="text-danger hover:bg-danger/10 hover:text-danger"
                                  disabled={busyTableId !== null}
                                  onClick={() => void handleDeleteTable(table)}
                                >
                                  {t("delete")}
                                </Button>
                              </>
                            ) : null}
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {floorDialog ? (
        <FloorDialog
          floor={floorDialog.floor}
          onClose={() => setFloorDialog(null)}
          onSubmit={handleFloorSubmit}
        />
      ) : null}

      {tableDialog ? (
        <TableDialog
          table={tableDialog.table}
          floors={floors}
          onClose={() => setTableDialog(null)}
          onSubmit={handleTableSubmit}
        />
      ) : null}
    </div>
  );
}
