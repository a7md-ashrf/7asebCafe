import { randomUUID } from "node:crypto";
import type { PublicUser } from "../../../shared/auth";
import {
  parseApplyCouponInput,
  parseCouponInput,
  type ApplyCouponInput,
  type Coupon,
} from "../../../shared/customers";
import type { Order } from "../../../shared/orders";
import type { Adjustment } from "../../../shared/pricing";
import type { SqliteDatabase } from "../../db/connection";
import { recordAuditEvent } from "../audit-log";
import { buildOrder, recalculateOrderTotals, requireEditableOrder } from "../orders/order-service";
import { ServiceError } from "../service-error";

export interface CouponMutationContext {
  actor: PublicUser;
  operationId?: string;
  now?: Date;
}

interface CouponRow {
  id: string;
  code: string;
  discount_type: "fixed" | "percent";
  discount_value: number;
  min_subtotal_minor: number;
  max_uses: number | null;
  active: number;
  created_at: string;
  updated_at: string;
}

interface CouponWithUsesRow extends CouponRow {
  uses: number;
}

function mapCoupon(row: CouponWithUsesRow): Coupon {
  const adjustment: Adjustment =
    row.discount_type === "fixed"
      ? { type: "fixed", amountMinor: row.discount_value }
      : { type: "percent", basisPoints: row.discount_value };
  return {
    id: row.id,
    code: row.code,
    adjustment,
    minSubtotalMinor: row.min_subtotal_minor,
    maxUses: row.max_uses,
    active: row.active === 1,
    uses: row.uses,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function getCouponRow(database: SqliteDatabase, couponId: string): CouponRow | undefined {
  return database.prepare("SELECT * FROM coupons WHERE id = ?").get(couponId) as
    | CouponRow
    | undefined;
}

function requireCouponRow(database: SqliteDatabase, couponId: string): CouponRow {
  const row = getCouponRow(database, couponId);
  if (!row) throw new ServiceError(404, "coupon_not_found", "Coupon not found");
  return row;
}

function getCouponById(database: SqliteDatabase, couponId: string): Coupon | undefined {
  const row = database
    .prepare(
      `SELECT c.*, (
        SELECT COUNT(*) FROM orders o
        WHERE o.coupon_id = c.id AND o.status IN ('open', 'held', 'completed')
      ) AS uses
      FROM coupons c WHERE c.id = ?`,
    )
    .get(couponId) as CouponWithUsesRow | undefined;
  return row ? mapCoupon(row) : undefined;
}

function assertCodeAvailable(database: SqliteDatabase, code: string, excludeId?: string): void {
  const existing = excludeId
    ? database
        .prepare("SELECT id FROM coupons WHERE code = ? COLLATE NOCASE AND id <> ?")
        .get(code, excludeId)
    : database.prepare("SELECT id FROM coupons WHERE code = ? COLLATE NOCASE").get(code);
  if (existing) throw new ServiceError(409, "coupon_code_taken", "Coupon code is already in use");
}

function adjustmentToColumns(adjustment: Adjustment): {
  type: "fixed" | "percent";
  value: number;
} {
  return adjustment.type === "fixed"
    ? { type: "fixed", value: adjustment.amountMinor }
    : { type: "percent", value: adjustment.basisPoints };
}

export function listCoupons(database: SqliteDatabase): Coupon[] {
  const rows = database
    .prepare(
      `SELECT c.*, (
        SELECT COUNT(*) FROM orders o
        WHERE o.coupon_id = c.id AND o.status IN ('open', 'held', 'completed')
      ) AS uses
      FROM coupons c
      ORDER BY c.active DESC, c.code COLLATE NOCASE ASC`,
    )
    .all() as CouponWithUsesRow[];
  return rows.map(mapCoupon);
}

export function createCoupon(
  database: SqliteDatabase,
  input: unknown,
  context: CouponMutationContext,
): Coupon {
  const parsed = parseCouponInput(input);
  const timestamp = (context.now ?? new Date()).toISOString();
  const id = randomUUID();
  const columns = adjustmentToColumns(parsed.adjustment);

  database.transaction(() => {
    assertCodeAvailable(database, parsed.code);
    database
      .prepare(
        `INSERT INTO coupons (
          id, code, discount_type, discount_value, min_subtotal_minor,
          max_uses, active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        parsed.code,
        columns.type,
        columns.value,
        parsed.minSubtotalMinor,
        parsed.maxUses,
        parsed.active ? 1 : 0,
        timestamp,
        timestamp,
      );
    recordAuditEvent(database, {
      actor: context.actor,
      action: "coupon.created",
      entityType: "coupon",
      entityId: id,
      metadata: { code: parsed.code },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return getCouponById(database, id) as Coupon;
}

export function updateCoupon(
  database: SqliteDatabase,
  couponId: string,
  input: unknown,
  context: CouponMutationContext,
): Coupon {
  const parsed = parseCouponInput(input);
  const timestamp = (context.now ?? new Date()).toISOString();
  const columns = adjustmentToColumns(parsed.adjustment);

  database.transaction(() => {
    requireCouponRow(database, couponId);
    assertCodeAvailable(database, parsed.code, couponId);
    database
      .prepare(
        `UPDATE coupons SET
          code = ?, discount_type = ?, discount_value = ?, min_subtotal_minor = ?,
          max_uses = ?, active = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        parsed.code,
        columns.type,
        columns.value,
        parsed.minSubtotalMinor,
        parsed.maxUses,
        parsed.active ? 1 : 0,
        timestamp,
        couponId,
      );
    recordAuditEvent(database, {
      actor: context.actor,
      action: "coupon.updated",
      entityType: "coupon",
      entityId: couponId,
      metadata: { code: parsed.code },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return getCouponById(database, couponId) as Coupon;
}

export function deleteCoupon(
  database: SqliteDatabase,
  couponId: string,
  context: CouponMutationContext,
): void {
  const timestamp = (context.now ?? new Date()).toISOString();

  database.transaction(() => {
    const row = requireCouponRow(database, couponId);
    database.prepare("DELETE FROM coupons WHERE id = ?").run(couponId);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "coupon.deleted",
      entityType: "coupon",
      entityId: couponId,
      metadata: { code: row.code },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();
}

export function applyOrderCoupon(
  database: SqliteDatabase,
  orderId: string,
  input: unknown,
  context: CouponMutationContext,
): Order {
  const parsed: ApplyCouponInput = parseApplyCouponInput(input);
  const timestamp = (context.now ?? new Date()).toISOString();

  database.transaction(() => {
    const order = requireEditableOrder(database, orderId);
    const coupon = database
      .prepare("SELECT * FROM coupons WHERE code = ? COLLATE NOCASE")
      .get(parsed.code) as CouponRow | undefined;
    if (!coupon || coupon.active !== 1) {
      throw new ServiceError(409, "coupon_unavailable", "Coupon is not available");
    }
    if (order.coupon_id === coupon.id) {
      throw new ServiceError(
        409,
        "coupon_already_applied",
        "Coupon is already applied to this order",
      );
    }
    if (order.subtotal_minor < coupon.min_subtotal_minor) {
      throw new ServiceError(
        409,
        "coupon_min_subtotal",
        "Order subtotal is below the coupon minimum",
      );
    }
    if (coupon.max_uses !== null) {
      const usage = database
        .prepare(
          `SELECT COUNT(*) AS count FROM orders
           WHERE coupon_id = ? AND status IN ('open', 'held', 'completed') AND id <> ?`,
        )
        .get(coupon.id, orderId) as { count: number };
      if (usage.count >= coupon.max_uses) {
        throw new ServiceError(409, "coupon_usage_limit", "Coupon usage limit has been reached");
      }
    }

    const columns = adjustmentToColumns(
      coupon.discount_type === "fixed"
        ? { type: "fixed", amountMinor: coupon.discount_value }
        : { type: "percent", basisPoints: coupon.discount_value },
    );
    database
      .prepare(
        `UPDATE orders SET
          coupon_id = ?, coupon_code = ?, discount_type = ?, discount_value = ?
         WHERE id = ?`,
      )
      .run(coupon.id, coupon.code, columns.type, columns.value, orderId);
    recalculateOrderTotals(database, orderId, timestamp);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "order.coupon_applied",
      entityType: "order",
      entityId: orderId,
      metadata: { orderNumber: order.order_number, couponId: coupon.id, code: coupon.code },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return buildOrder(database, orderId);
}

export function removeOrderCoupon(
  database: SqliteDatabase,
  orderId: string,
  context: CouponMutationContext,
): Order {
  const timestamp = (context.now ?? new Date()).toISOString();

  database.transaction(() => {
    const order = requireEditableOrder(database, orderId);
    if (order.coupon_id === null && order.coupon_code === null) {
      throw new ServiceError(409, "no_coupon_applied", "No coupon is applied to this order");
    }
    database
      .prepare(
        `UPDATE orders SET
          coupon_id = NULL, coupon_code = NULL, discount_type = NULL, discount_value = 0
         WHERE id = ?`,
      )
      .run(orderId);
    recalculateOrderTotals(database, orderId, timestamp);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "order.coupon_removed",
      entityType: "order",
      entityId: orderId,
      metadata: { orderNumber: order.order_number, code: order.coupon_code },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return buildOrder(database, orderId);
}
