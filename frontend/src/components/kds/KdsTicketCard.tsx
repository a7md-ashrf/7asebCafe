"use client";

import { useTranslations } from "use-intl";
import { KitchenStatusBadge } from "@/components/orders/OrderBadges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { KitchenTicket, KitchenTicketItem } from "@/lib/kitchen-api";
import type { KitchenItemStatus } from "@/lib/orders-api";

export type KdsTicketStage = "new" | "preparing" | "ready";

export function ticketStage(ticket: KitchenTicket): KdsTicketStage {
  const remaining = ticket.items.filter((item) => item.kitchenStatus !== "served");
  if (remaining.length > 0 && remaining.every((item) => item.kitchenStatus === "pending")) {
    return "new";
  }
  if (remaining.length > 0 && remaining.every((item) => item.kitchenStatus === "ready")) {
    return "ready";
  }
  return "preparing";
}

function itemAction(status: KitchenItemStatus): {
  target: KitchenItemStatus;
  labelKey: "startItem" | "readyItem" | "serveItem";
} | null {
  if (status === "pending") return { target: "preparing", labelKey: "startItem" };
  if (status === "preparing") return { target: "ready", labelKey: "readyItem" };
  if (status === "ready") return { target: "served", labelKey: "serveItem" };
  return null;
}

interface KdsTicketCardProps {
  ticket: KitchenTicket;
  nowMs: number;
  disabled: boolean;
  onUpdate: (itemIds: string[], kitchenStatus: KitchenItemStatus) => void;
}

export function KdsTicketCard({ ticket, nowMs, disabled, onUpdate }: KdsTicketCardProps) {
  const t = useTranslations("kdsPage");
  const labels = useTranslations("orderLabels");
  const stage = ticketStage(ticket);

  const elapsedSource = Date.parse(ticket.createdAt);
  const elapsedMinutes =
    nowMs > 0 && !Number.isNaN(elapsedSource)
      ? Math.max(0, Math.floor((nowMs - elapsedSource) / 60_000))
      : 0;
  const pendingIds = ticket.items
    .filter((item) => item.kitchenStatus === "pending")
    .map((item) => item.id);
  const pendingOrPreparingIds = ticket.items
    .filter((item) => item.kitchenStatus === "pending" || item.kitchenStatus === "preparing")
    .map((item) => item.id);
  const readyIds = ticket.items
    .filter((item) => item.kitchenStatus === "ready")
    .map((item) => item.id);

  function renderItem(item: KitchenTicketItem) {
    const action = itemAction(item.kitchenStatus);
    const served = item.kitchenStatus === "served";
    return (
      <li
        key={item.id}
        className={`rounded-xl border border-line p-3 ${
          served ? "bg-surface-2/20 opacity-60" : "bg-surface-2/50"
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-bold text-ink">
              <span className="me-1.5 tabular-nums text-muted">
                {t("ticket.quantity", { count: item.quantity })}
              </span>
              {item.productName}
              {item.variantName ? (
                <span className="font-semibold text-muted"> · {item.variantName}</span>
              ) : null}
            </p>
            {item.addons.length > 0 ? (
              <p className="mt-0.5 text-xs leading-5 text-muted">
                {item.addons
                  .map((addon) => `${addon.name}${addon.quantity > 1 ? ` ×${addon.quantity}` : ""}`)
                  .join(" · ")}
              </p>
            ) : null}
            {item.notes ? (
              <p className="mt-0.5 text-xs font-semibold leading-5 text-ink">{item.notes}</p>
            ) : null}
          </div>
          <KitchenStatusBadge status={item.kitchenStatus} />
        </div>
        {action ? (
          <div className="mt-2 flex justify-end">
            <Button
              variant={item.kitchenStatus === "ready" ? "primary" : "secondary"}
              disabled={disabled}
              onClick={() => onUpdate([item.id], action.target)}
            >
              {t(`ticket.${action.labelKey}`)}
            </Button>
          </div>
        ) : null}
      </li>
    );
  }

  return (
    <article className="rounded-2xl border border-line bg-surface p-4 shadow-brand-card">
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-base font-black text-ink">
              {t("ticket.orderNumber", { number: ticket.orderNumber })}
            </h4>
            {ticket.paid ? <Badge variant="success">{t("ticket.paid")}</Badge> : null}
          </div>
          <p className="mt-0.5 text-xs font-semibold text-muted">
            {ticket.tableName ? `${ticket.tableName} · ` : ""}
            {labels(`types.${ticket.orderType}`)}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-bold tabular-nums text-muted">
          {t("ticket.elapsed", { count: elapsedMinutes })}
        </span>
      </header>

      {ticket.notes ? (
        <p className="mt-2 rounded-lg bg-warning/10 px-3 py-2 text-xs leading-5 text-warning">
          <span className="font-bold">{t("ticket.notes")}: </span>
          {ticket.notes}
        </p>
      ) : null}

      <ul className="mt-3 space-y-2">{ticket.items.map(renderItem)}</ul>

      <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
        {stage === "new" && pendingIds.length > 0 ? (
          <Button
            className="flex-1"
            disabled={disabled}
            onClick={() => onUpdate(pendingIds, "preparing")}
          >
            {t("ticket.startAll")}
          </Button>
        ) : null}
        {stage === "preparing" ? (
          <>
            {pendingOrPreparingIds.length > 0 ? (
              <Button
                className="flex-1"
                disabled={disabled}
                onClick={() => onUpdate(pendingOrPreparingIds, "ready")}
              >
                {t("ticket.readyAll")}
              </Button>
            ) : null}
            {readyIds.length > 0 ? (
              <Button
                variant="secondary"
                className="flex-1"
                disabled={disabled}
                onClick={() => onUpdate(readyIds, "served")}
              >
                {t("ticket.serveReady")}
              </Button>
            ) : null}
          </>
        ) : null}
        {stage === "ready" && readyIds.length > 0 ? (
          <Button
            className="flex-1"
            disabled={disabled}
            onClick={() => onUpdate(readyIds, "served")}
          >
            {t("ticket.serveAll")}
          </Button>
        ) : null}
      </div>
    </article>
  );
}
