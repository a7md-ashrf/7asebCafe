import { randomUUID } from "node:crypto";
import type { PublicUser } from "../../../shared/auth";
import { parseLoyaltyAdjustmentInput, type LoyaltyEntry } from "../../../shared/customers";
import type { SqliteDatabase } from "../../db/connection";
import { recordAuditEvent } from "../audit-log";
import { ServiceError } from "../service-error";

export interface LoyaltyMutationContext {
  actor: PublicUser;
  operationId?: string;
  now?: Date;
}

interface LoyaltyEntryRow {
  id: string;
  customer_id: string;
  order_id: string | null;
  points: number;
  reason: string;
  created_by_user_id: string | null;
  created_at: string;
}

interface OrderLoyaltyRow {
  id: string;
  order_number: number;
  customer_id: string | null;
  total_minor: number;
  loyalty_points_awarded: number;
}

function mapLoyaltyEntry(row: LoyaltyEntryRow): LoyaltyEntry {
  return {
    id: row.id,
    customerId: row.customer_id,
    orderId: row.order_id,
    points: row.points,
    reason: row.reason,
    createdByUserId: row.created_by_user_id,
    createdAt: row.created_at,
  };
}

export function listCustomerLoyaltyEntries(
  database: SqliteDatabase,
  customerId: string,
): LoyaltyEntry[] {
  const rows = database
    .prepare(
      `SELECT * FROM customer_loyalty_entries
       WHERE customer_id = ?
       ORDER BY created_at DESC, id DESC`,
    )
    .all(customerId) as LoyaltyEntryRow[];
  return rows.map(mapLoyaltyEntry);
}

export function awardLoyaltyForOrder(
  database: SqliteDatabase,
  orderId: string,
  timestamp: string,
  actor?: PublicUser,
): number {
  const order = database
    .prepare(
      `SELECT id, order_number, customer_id, total_minor, loyalty_points_awarded
       FROM orders WHERE id = ?`,
    )
    .get(orderId) as OrderLoyaltyRow | undefined;
  if (!order || !order.customer_id || order.loyalty_points_awarded > 0) return 0;

  const points = Math.floor(order.total_minor / 100);
  if (points <= 0) return 0;

  const updated = database
    .prepare(
      "UPDATE customers SET loyalty_points = loyalty_points + ?, updated_at = ? WHERE id = ?",
    )
    .run(points, timestamp, order.customer_id);
  if (updated.changes === 0) return 0;

  database
    .prepare("UPDATE orders SET loyalty_points_awarded = ? WHERE id = ?")
    .run(points, orderId);
  database
    .prepare(
      `INSERT INTO customer_loyalty_entries (
        id, customer_id, order_id, points, reason, created_by_user_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      randomUUID(),
      order.customer_id,
      orderId,
      points,
      `Order #${order.order_number}`,
      actor?.id ?? null,
      timestamp,
    );
  recordAuditEvent(database, {
    actor: actor ?? null,
    action: "customer.loyalty_earned",
    entityType: "customer",
    entityId: order.customer_id,
    metadata: { orderId, orderNumber: order.order_number, points },
    createdAt: timestamp,
  });
  return points;
}

export function adjustCustomerLoyalty(
  database: SqliteDatabase,
  customerId: string,
  input: unknown,
  context: LoyaltyMutationContext,
): number {
  const parsed = parseLoyaltyAdjustmentInput(input);
  const timestamp = (context.now ?? new Date()).toISOString();
  let balance = 0;

  database.transaction(() => {
    const customer = database
      .prepare("SELECT id, loyalty_points FROM customers WHERE id = ?")
      .get(customerId) as { id: string; loyalty_points: number } | undefined;
    if (!customer) throw new ServiceError(404, "customer_not_found", "Customer not found");

    balance = customer.loyalty_points + parsed.points;
    if (balance < 0) {
      throw new ServiceError(
        409,
        "insufficient_loyalty_points",
        "Adjustment would make the loyalty balance negative",
      );
    }

    database
      .prepare("UPDATE customers SET loyalty_points = ?, updated_at = ? WHERE id = ?")
      .run(balance, timestamp, customerId);
    database
      .prepare(
        `INSERT INTO customer_loyalty_entries (
          id, customer_id, order_id, points, reason, created_by_user_id, created_at
        ) VALUES (?, ?, NULL, ?, ?, ?, ?)`,
      )
      .run(randomUUID(), customerId, parsed.points, parsed.reason, context.actor.id, timestamp);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "customer.loyalty_adjusted",
      entityType: "customer",
      entityId: customerId,
      metadata: { points: parsed.points, reason: parsed.reason, balance },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return balance;
}
