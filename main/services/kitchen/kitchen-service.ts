import type { PublicUser } from "../../../shared/auth";
import {
  parseUpdateKitchenItemsInput,
  type KitchenTicket,
  type KitchenTicketAddon,
  type KitchenTicketItem,
} from "../../../shared/kitchen";
import type { KitchenItemStatus, OrderStatus, OrderType } from "../../../shared/orders";
import type { SqliteDatabase } from "../../db/connection";
import { recordAuditEvent } from "../audit-log";
import { ServiceError } from "../service-error";

export interface KitchenMutationContext {
  actor: PublicUser;
  operationId?: string;
  now?: Date;
}

interface TicketOrderRow {
  id: string;
  order_number: number;
  order_type: OrderType;
  table_id: string | null;
  table_name: string | null;
  notes: string;
  status: OrderStatus;
  created_at: string;
}

interface TicketItemRow {
  id: string;
  order_id: string;
  product_name: string;
  variant_name: string | null;
  quantity: number;
  notes: string;
  sort_order: number;
  kitchen_status: KitchenItemStatus;
  kitchen_updated_at: string | null;
}

interface TicketAddonRow {
  order_item_id: string;
  addon_name: string;
  quantity: number;
}

const TICKET_ORDER_SELECT = `
  SELECT o.id, o.order_number, o.order_type, o.table_id, t.name AS table_name,
         o.notes, o.status, o.created_at
  FROM orders o
  LEFT JOIN dining_tables t ON t.id = o.table_id
`;

function listTicketAddons(
  database: SqliteDatabase,
  orderId: string,
): Map<string, KitchenTicketAddon[]> {
  const rows = database
    .prepare(
      `SELECT a.order_item_id, a.addon_name, a.quantity
       FROM order_item_addons a
       JOIN order_items i ON i.id = a.order_item_id
       WHERE i.order_id = ?
       ORDER BY a.sort_order ASC, a.created_at ASC, a.id ASC`,
    )
    .all(orderId) as TicketAddonRow[];
  const byItem = new Map<string, KitchenTicketAddon[]>();
  for (const row of rows) {
    const list = byItem.get(row.order_item_id) ?? [];
    list.push({ name: row.addon_name, quantity: row.quantity });
    byItem.set(row.order_item_id, list);
  }
  return byItem;
}

function buildTicket(database: SqliteDatabase, order: TicketOrderRow): KitchenTicket | null {
  const itemRows = database
    .prepare(
      `SELECT * FROM order_items
       WHERE order_id = ?
       ORDER BY sort_order ASC, created_at ASC, id ASC`,
    )
    .all(order.id) as TicketItemRow[];
  if (itemRows.length === 0) return null;
  if (itemRows.every((item) => item.kitchen_status === "served")) return null;

  const addonsByItem = listTicketAddons(database, order.id);
  const items: KitchenTicketItem[] = itemRows.map((item) => ({
    id: item.id,
    productName: item.product_name,
    variantName: item.variant_name,
    quantity: item.quantity,
    notes: item.notes,
    addons: addonsByItem.get(item.id) ?? [],
    kitchenStatus: item.kitchen_status,
    kitchenUpdatedAt: item.kitchen_updated_at,
    sortOrder: item.sort_order,
  }));

  return {
    orderId: order.id,
    orderNumber: order.order_number,
    orderType: order.order_type,
    tableId: order.table_id,
    tableName: order.table_name,
    notes: order.notes,
    paid: order.status === "completed",
    createdAt: order.created_at,
    items,
  };
}

function getKitchenTicket(database: SqliteDatabase, orderId: string): KitchenTicket | null {
  const order = database
    .prepare(`${TICKET_ORDER_SELECT} WHERE o.id = ? AND o.status IN ('open', 'completed')`)
    .get(orderId) as TicketOrderRow | undefined;
  if (!order) return null;
  return buildTicket(database, order);
}

export function listKitchenTickets(database: SqliteDatabase): KitchenTicket[] {
  const orders = database
    .prepare(
      `${TICKET_ORDER_SELECT}
       WHERE o.status IN ('open', 'completed')
         AND EXISTS (
           SELECT 1 FROM order_items i
           WHERE i.order_id = o.id AND i.kitchen_status <> 'served'
         )
       ORDER BY o.order_number ASC`,
    )
    .all() as TicketOrderRow[];
  const tickets: KitchenTicket[] = [];
  for (const order of orders) {
    const ticket = buildTicket(database, order);
    if (ticket) tickets.push(ticket);
  }
  return tickets;
}

export function updateKitchenTicketItems(
  database: SqliteDatabase,
  orderId: string,
  input: unknown,
  context: KitchenMutationContext,
): KitchenTicket | null {
  const parsed = parseUpdateKitchenItemsInput(input);
  const timestamp = (context.now ?? new Date()).toISOString();

  database.transaction(() => {
    const order = database
      .prepare("SELECT id, order_number, status FROM orders WHERE id = ?")
      .get(orderId) as { id: string; order_number: number; status: OrderStatus } | undefined;
    if (!order) throw new ServiceError(404, "order_not_found", "Order not found");
    if (order.status !== "open" && order.status !== "completed") {
      throw new ServiceError(
        409,
        "order_not_in_kitchen",
        `Order cannot be updated in the kitchen in status ${order.status}`,
      );
    }

    const itemRows = database
      .prepare("SELECT id, kitchen_status FROM order_items WHERE order_id = ?")
      .all(orderId) as Array<{ id: string; kitchen_status: KitchenItemStatus }>;
    const statusById = new Map(itemRows.map((row) => [row.id, row.kitchen_status]));
    for (const itemId of parsed.itemIds) {
      if (!statusById.has(itemId)) {
        throw new ServiceError(404, "order_item_not_found", "Order item not found");
      }
    }

    const update = database.prepare(
      "UPDATE order_items SET kitchen_status = ?, kitchen_updated_at = ? WHERE id = ? AND order_id = ?",
    );
    const changes = parsed.itemIds.map((itemId) => {
      const from = statusById.get(itemId) as KitchenItemStatus;
      update.run(parsed.kitchenStatus, timestamp, itemId, orderId);
      return { itemId, from, to: parsed.kitchenStatus };
    });

    recordAuditEvent(database, {
      actor: context.actor,
      action: "kitchen.item_status_changed",
      entityType: "order",
      entityId: orderId,
      metadata: {
        orderNumber: order.order_number,
        kitchenStatus: parsed.kitchenStatus,
        changes,
      },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return getKitchenTicket(database, orderId);
}
