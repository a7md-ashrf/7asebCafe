import { randomUUID } from "node:crypto";
import type { PublicUser } from "../../../shared/auth";
import type { SqliteDatabase } from "../../db/connection";
import { recordAuditEvent } from "../audit-log";

interface RecipeUsageRow {
  inventory_item_id: string;
  per_unit_milli: number;
  quantity: number;
}

export function consumeInventoryForOrder(
  database: SqliteDatabase,
  orderId: string,
  timestamp: string,
  actor?: PublicUser,
): number {
  const order = database.prepare("SELECT order_number FROM orders WHERE id = ?").get(orderId) as
    | { order_number: number }
    | undefined;
  if (!order) return 0;

  const rows = database
    .prepare(
      `SELECT r.inventory_item_id, r.quantity_milli AS per_unit_milli, oi.quantity AS quantity
       FROM order_items oi
       JOIN product_recipe_items r ON r.product_id = oi.product_id
       WHERE oi.order_id = ?
       ORDER BY r.inventory_item_id ASC`,
    )
    .all(orderId) as RecipeUsageRow[];
  if (rows.length === 0) return 0;

  const requiredByItem = new Map<string, number>();
  for (const row of rows) {
    const required = row.per_unit_milli * row.quantity;
    requiredByItem.set(
      row.inventory_item_id,
      (requiredByItem.get(row.inventory_item_id) ?? 0) + required,
    );
  }

  const insertMovement = database.prepare(
    `INSERT INTO inventory_movements (
      id, item_id, movement_type, quantity_delta_milli, note, order_id,
      created_by_user_id, created_at
    ) VALUES (?, ?, 'usage', ?, ?, ?, ?, ?)`,
  );
  const updateStock = database.prepare(
    "UPDATE inventory_items SET stock_milli = stock_milli + ?, updated_at = ? WHERE id = ?",
  );

  for (const [itemId, requiredMilli] of requiredByItem) {
    const deltaMilli = -requiredMilli;
    updateStock.run(deltaMilli, timestamp, itemId);
    insertMovement.run(
      randomUUID(),
      itemId,
      deltaMilli,
      `Order #${order.order_number}`,
      orderId,
      actor?.id ?? null,
      timestamp,
    );
  }

  recordAuditEvent(database, {
    actor: actor ?? null,
    action: "inventory.usage_recorded",
    entityType: "order",
    entityId: orderId,
    metadata: {
      orderId,
      orderNumber: order.order_number,
      itemCount: requiredByItem.size,
    },
    createdAt: timestamp,
  });
  return requiredByItem.size;
}
