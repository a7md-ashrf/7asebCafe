"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "use-intl";
import { KdsTicketCard, ticketStage } from "@/components/kds/KdsTicketCard";
import { ServiceHeader } from "@/components/service/ServiceHeader";
import { Alert } from "@/components/ui/alert";
import { AppIcon } from "@/components/ui/app-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { useAuth } from "@/lib/auth-store";
import { kitchenApi, type KitchenTicket } from "@/lib/kitchen-api";
import type { KitchenItemStatus } from "@/lib/orders-api";
import { useOrderErrorMessage } from "@/lib/use-order-error";

const COLUMN_KEYS = ["new", "preparing", "ready"] as const;

export function KdsScreen() {
  const t = useTranslations("kdsPage");
  const auth = useAuth();
  const canView = auth.permissions.includes("kitchen.view");
  const canManage = auth.permissions.includes("kitchen.manage");
  const describeError = useOrderErrorMessage();

  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [tickets, setTickets] = useState<KitchenTicket[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(0);
  const [refreshCounter, setRefreshCounter] = useState(0);
  const requestIdRef = useRef("");

  useEffect(() => {
    if (!canView) return;
    let active = true;
    const requestId = `kds:${refreshCounter}`;
    requestIdRef.current = requestId;
    kitchenApi
      .listTickets()
      .then((loaded) => {
        if (!active || requestIdRef.current !== requestId) return;
        setTickets(loaded);
        setNowMs(Date.now());
        setLoadError(null);
        setLoadState("ready");
      })
      .catch((problem: unknown) => {
        if (!active || requestIdRef.current !== requestId) return;
        setLoadError(describeError(problem));
        setLoadState((previous) => (previous === "ready" ? "ready" : "error"));
      });
    return () => {
      active = false;
    };
  }, [canView, refreshCounter, describeError]);

  useEffect(() => {
    if (!canView) return;
    const timer = setInterval(() => setRefreshCounter((value) => value + 1), 5000);
    return () => clearInterval(timer);
  }, [canView]);

  async function handleUpdate(
    orderId: string,
    itemIds: string[],
    kitchenStatus: KitchenItemStatus,
  ): Promise<void> {
    if (busyOrderId || itemIds.length === 0) return;
    setBusyOrderId(orderId);
    setActionError(null);
    try {
      const updated = await kitchenApi.updateTicketItems(orderId, { itemIds, kitchenStatus });
      requestIdRef.current = `kds-local:${Date.now()}`;
      setTickets((previous) =>
        updated
          ? previous.map((ticket) => (ticket.orderId === orderId ? updated : ticket))
          : previous.filter((ticket) => ticket.orderId !== orderId),
      );
    } catch (problem) {
      const message = describeError(problem);
      setActionError(message);
      setRefreshCounter((value) => value + 1);
    } finally {
      setBusyOrderId(null);
    }
  }

  return (
    <div className="min-h-screen bg-app-bg text-ink">
      <ServiceHeader serviceName={t("serviceName")} />
      <main className="mx-auto w-full max-w-[1600px] space-y-5 px-4 py-5 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-black tracking-tight text-ink">{t("title")}</h1>
            <p className="mt-1.5 text-sm leading-6 text-muted">{t("description")}</p>
          </div>
          {canView ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted">{t("autoRefresh")}</span>
              <Button
                variant="secondary"
                onClick={() => {
                  setLoadError(null);
                  setRefreshCounter((value) => value + 1);
                }}
              >
                <AppIcon name="rotate-ccw" />
                {t("refresh")}
              </Button>
            </div>
          ) : null}
        </div>

        {!canView ? (
          <EmptyState
            icon={<AppIcon name="lock" className="h-5 w-5" />}
            title={t("accessDeniedTitle")}
            description={t("accessDeniedDescription")}
          />
        ) : loadState === "loading" ? (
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
          <>
            {loadError ? <Alert variant="error">{loadError}</Alert> : null}
            {actionError ? <Alert variant="error">{actionError}</Alert> : null}

            {tickets.length === 0 ? (
              <EmptyState
                icon={<AppIcon name="inbox" className="h-5 w-5" />}
                title={t("emptyTitle")}
                description={t("emptyDescription")}
              />
            ) : (
              <div className="grid gap-4 lg:grid-cols-3">
                {COLUMN_KEYS.map((columnKey) => {
                  const columnTickets = tickets.filter(
                    (ticket) => ticketStage(ticket) === columnKey,
                  );
                  return (
                    <section key={columnKey} className="space-y-3 rounded-2xl bg-surface-2/50 p-3">
                      <div className="flex items-center justify-between gap-2 px-1">
                        <h2 className="text-sm font-extrabold text-ink">
                          {t(`columns.${columnKey}`)}
                        </h2>
                        <Badge variant="neutral">{columnTickets.length}</Badge>
                      </div>
                      {columnTickets.length === 0 ? (
                        <p className="rounded-xl border border-dashed border-line px-3 py-6 text-center text-xs text-muted">
                          {t("noTicketsInColumn")}
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {columnTickets.map((ticket) => (
                            <KdsTicketCard
                              key={ticket.orderId}
                              ticket={ticket}
                              nowMs={nowMs}
                              disabled={!canManage || busyOrderId !== null}
                              onUpdate={(itemIds, kitchenStatus) =>
                                void handleUpdate(ticket.orderId, itemIds, kitchenStatus)
                              }
                            />
                          ))}
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
