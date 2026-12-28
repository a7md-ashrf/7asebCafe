import { randomUUID } from "node:crypto";
import type { PublicUser } from "../../../shared/auth";
import { ValidationError, type ValidationIssue } from "../../../shared/errors";
import { percentToBasisPoints } from "../../../shared/money";
import {
  parseAddOrderItemInput,
  parseCancelOrderInput,
  parseCreateOrderInput,
  parseOrderListQuery,
  parseUpdateOrderInput,
  parseUpdateOrderItemInput,
  type Order,
  type OrderCharge,
  type OrderItem,
  type OrderItemAddon,
  type OrderListQuery,
  type OrderStatus,
  type OrderStatusEvent,
  type OrderSummary,
  type OrderType,
  type KitchenItemStatus,
} from "../../../shared/orders";
import { priceOrder, type Adjustment, type PricingResult } from "../../../shared/pricing";
import type { SqliteDatabase } from "../../db/connection";
import { recordAuditEvent } from "../audit-log";
import { getProductById } from "../catalog/products-service";
import { ServiceError } from "../service-error";
import { getAppSettings } from "../settings-service";
import {
  computeOrderBalanceMinor,
  computeOrderPaymentStatus,
  getOrderPaymentTotals,
  listOrderPayments,
  listOrderRefunds,
} from "./order-ledger";
import { resolveAddonSelections, resolveCatalogItem } from "./order-item-resolution";

export interface OrderMutationContext {
  actor: PublicUser;
  operationId?: string;
  now?: Date;
}

export interface OrderRow {
  id: string;
  order_number: number;
  order_type: OrderType;
  status: OrderStatus;
  table_id: string | null;
  customer_id: string | null;
  coupon_id: string | null;
  coupon_code: string | null;
  loyalty_points_awarded: number;
  notes: string;
  discount_type: "fixed" | "percent" | null;
  discount_value: number;
  subtotal_minor: number;
  discount_minor: number;
  charges_total_minor: number;
  tax_enabled: number;
  tax_rate_bps: number;
  tax_minor: number;
  total_minor: number;
  created_by_user_id: string | null;
  created_at: string;
  updated_at: string;
  held_at: string | null;
  cancelled_at: string | null;
  completed_at: string | null;
}

interface OrderItemRow {
  id: string;
  order_id: string;
  product_id: string | null;
  product_name: string;
  variant_id: string | null;
  variant_name: string | null;
  unit_price_minor: number;
  quantity: number;
  notes: string;
  sort_order: number;
  kitchen_status: KitchenItemStatus;
  created_at: string;
  updated_at: string;
}

interface OrderItemAddonRow {
  id: string;
  order_item_id: string;
  addon_id: string | null;
  addon_name: string;
  price_minor: number;
  quantity: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

interface OrderChargeRow {
  id: string;
  order_id: string;
  name: string;
  charge_type: "fixed" | "percent";
  charge_value: number;
  taxable: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

interface OrderStatusHistoryRow {
  id: number;
  order_id: string;
  from_status: OrderStatus | null;
  to_status: OrderStatus;
  changed_by_user_id: string | null;
  note: string | null;
  changed_at: string;
}

interface OrderPricingData {
  itemRows: OrderItemRow[];
  addonRows: OrderItemAddonRow[];
  chargeRows: OrderChargeRow[];
  priced: PricingResult;
}

function adjustmentFromColumns(type: "fixed" | "percent" | null, value: number): Adjustment | null {
  if (type === null) return null;
  return type === "fixed"
    ? { type: "fixed", amountMinor: value }
    : { type: "percent", basisPoints: value };
}

function adjustmentToColumns(adjustment: Adjustment): {
  type: "fixed" | "percent";
  value: number;
} {
  return adjustment.type === "fixed"
    ? { type: "fixed", value: adjustment.amountMinor }
    : { type: "percent", value: adjustment.basisPoints };
}

function getOrderRow(database: SqliteDatabase, orderId: string): OrderRow | undefined {
  return database.prepare("SELECT * FROM orders WHERE id = ?").get(orderId) as OrderRow | undefined;
}

export function requireOrderRow(database: SqliteDatabase, orderId: string): OrderRow {
  const row = getOrderRow(database, orderId);
  if (!row) throw new ServiceError(404, "order_not_found", "Order not found");
  return row;
}

function getTableName(database: SqliteDatabase, tableId: string): string | null {
  const row = database.prepare("SELECT name FROM dining_tables WHERE id = ?").get(tableId) as
    | { name: string }
    | undefined;
  return row?.name ?? null;
}

function getCustomerName(database: SqliteDatabase, customerId: string): string | null {
  const row = database.prepare("SELECT name FROM customers WHERE id = ?").get(customerId) as
    | { name: string }
    | undefined;
  return row?.name ?? null;
}

function requireAssignableCustomer(database: SqliteDatabase, customerId: string): void {
  const row = database.prepare("SELECT id, active FROM customers WHERE id = ?").get(customerId) as
    | { id: string; active: number }
    | undefined;
  if (!row || row.active !== 1) {
    throw new ValidationError([{ field: "customerId", message: "Customer is not available" }]);
  }
}

function requireAssignableTable(database: SqliteDatabase, tableId: string): void {
  const row = database.prepare("SELECT id, active FROM dining_tables WHERE id = ?").get(tableId) as
    | { id: string; active: number }
    | undefined;
  if (!row || row.active !== 1) {
    throw new ValidationError([{ field: "tableId", message: "Table is not available" }]);
  }
}

function assertTableFree(database: SqliteDatabase, tableId: string, excludeOrderId?: string): void {
  const existing = excludeOrderId
    ? (database
        .prepare(
          `SELECT id, order_number FROM orders
           WHERE table_id = ? AND status IN ('open', 'held') AND id <> ?
           LIMIT 1`,
        )
        .get(tableId, excludeOrderId) as { id: string; order_number: number } | undefined)
    : (database
        .prepare(
          `SELECT id, order_number FROM orders
           WHERE table_id = ? AND status IN ('open', 'held')
           LIMIT 1`,
        )
        .get(tableId) as { id: string; order_number: number } | undefined);
  if (existing) {
    throw new ServiceError(
      409,
      "table_occupied",
      `Table already has active order #${existing.order_number}`,
    );
  }
}

function listItemRows(database: SqliteDatabase, orderId: string): OrderItemRow[] {
  return database
    .prepare(
      `SELECT * FROM order_items
       WHERE order_id = ?
       ORDER BY sort_order ASC, created_at ASC, id ASC`,
    )
    .all(orderId) as OrderItemRow[];
}

function listAddonRows(database: SqliteDatabase, orderId: string): OrderItemAddonRow[] {
  return database
    .prepare(
      `SELECT a.* FROM order_item_addons a
       JOIN order_items i ON i.id = a.order_item_id
       WHERE i.order_id = ?
       ORDER BY a.sort_order ASC, a.created_at ASC, a.id ASC`,
    )
    .all(orderId) as OrderItemAddonRow[];
}

function listChargeRows(database: SqliteDatabase, orderId: string): OrderChargeRow[] {
  return database
    .prepare(
      `SELECT * FROM order_charges
       WHERE order_id = ?
       ORDER BY sort_order ASC, created_at ASC, id ASC`,
    )
    .all(orderId) as OrderChargeRow[];
}

function listStatusHistoryRows(database: SqliteDatabase, orderId: string): OrderStatusHistoryRow[] {
  return database
    .prepare("SELECT * FROM order_status_history WHERE order_id = ? ORDER BY id ASC")
    .all(orderId) as OrderStatusHistoryRow[];
}

function mapAddonRow(row: OrderItemAddonRow): OrderItemAddon {
  return {
    id: row.id,
    addonId: row.addon_id,
    addonName: row.addon_name,
    priceMinor: row.price_minor,
    quantity: row.quantity,
    sortOrder: row.sort_order,
  };
}

function computeOrderPricing(database: SqliteDatabase, order: OrderRow): OrderPricingData {
  const itemRows = listItemRows(database, order.id);
  const addonRows = listAddonRows(database, order.id);
  const chargeRows = listChargeRows(database, order.id);
  const addonsByItem = new Map<string, OrderItemAddonRow[]>();

  for (const row of addonRows) {
    const list = addonsByItem.get(row.order_item_id) ?? [];
    list.push(row);
    addonsByItem.set(row.order_item_id, list);
  }

  const priced = priceOrder({
    lines: itemRows.map((item) => ({
      id: item.id,
      unitPriceMinor: item.unit_price_minor,
      quantity: item.quantity,
      addons: (addonsByItem.get(item.id) ?? []).map((addon) => ({
        id: addon.id,
        priceMinor: addon.price_minor,
        quantity: addon.quantity,
      })),
    })),
    discount: adjustmentFromColumns(order.discount_type, order.discount_value),
    charges: chargeRows.map((charge) => ({
      id: charge.id,
      name: charge.name,
      adjustment: adjustmentFromColumns(charge.charge_type, charge.charge_value) as Adjustment,
      taxable: charge.taxable === 1,
    })),
    tax: {
      enabled: order.tax_enabled === 1,
      rateBasisPoints: order.tax_rate_bps,
    },
  });

  return { itemRows, addonRows, chargeRows, priced };
}

export function recalculateOrderTotals(
  database: SqliteDatabase,
  orderId: string,
  timestamp: string,
): void {
  const order = requireOrderRow(database, orderId);
  const { priced } = computeOrderPricing(database, order);
  database
    .prepare(
      `UPDATE orders SET
        subtotal_minor = ?, discount_minor = ?, charges_total_minor = ?,
        tax_minor = ?, total_minor = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(
      priced.subtotalMinor,
      priced.discountMinor,
      priced.chargesTotalMinor,
      priced.taxMinor,
      priced.totalMinor,
      timestamp,
      orderId,
    );
}

export function buildOrder(database: SqliteDatabase, orderId: string): Order {
  const row = requireOrderRow(database, orderId);
  const { itemRows, addonRows, chargeRows, priced } = computeOrderPricing(database, row);
  const totals = getOrderPaymentTotals(database, orderId);
  const payments = listOrderPayments(database, orderId);
  const refunds = listOrderRefunds(database, orderId);
  const lineById = new Map(priced.lines.map((line) => [line.id, line.subtotalMinor]));
  const addonsByItem = new Map<string, OrderItemAddon[]>();

  for (const addonRow of addonRows) {
    const list = addonsByItem.get(addonRow.order_item_id) ?? [];
    list.push(mapAddonRow(addonRow));
    addonsByItem.set(addonRow.order_item_id, list);
  }

  const items: OrderItem[] = itemRows.map((item) => ({
    id: item.id,
    productId: item.product_id,
    productName: item.product_name,
    variantId: item.variant_id,
    variantName: item.variant_name,
    unitPriceMinor: item.unit_price_minor,
    quantity: item.quantity,
    notes: item.notes,
    sortOrder: item.sort_order,
    kitchenStatus: item.kitchen_status,
    addons: addonsByItem.get(item.id) ?? [],
    lineSubtotalMinor: lineById.get(item.id) ?? 0,
  }));

  const chargeRowById = new Map(chargeRows.map((charge) => [charge.id, charge]));
  const charges: OrderCharge[] = priced.charges.map((charge) => {
    const source = charge.id ? chargeRowById.get(charge.id) : undefined;
    return {
      id: charge.id ?? "",
      name: charge.name,
      adjustment: charge.adjustment,
      taxable: charge.taxable,
      sortOrder: source?.sort_order ?? 0,
      amountMinor: charge.amountMinor,
    };
  });

  const statusHistory: OrderStatusEvent[] = listStatusHistoryRows(database, orderId).map(
    (historyRow) => ({
      id: historyRow.id,
      fromStatus: historyRow.from_status,
      toStatus: historyRow.to_status,
      changedByUserId: historyRow.changed_by_user_id,
      note: historyRow.note,
      changedAt: historyRow.changed_at,
    }),
  );

  return {
    id: row.id,
    orderNumber: row.order_number,
    orderType: row.order_type,
    status: row.status,
    tableId: row.table_id,
    tableName: row.table_id ? getTableName(database, row.table_id) : null,
    customerId: row.customer_id,
    customerName: row.customer_id ? getCustomerName(database, row.customer_id) : null,
    couponId: row.coupon_id,
    couponCode: row.coupon_code,
    notes: row.notes,
    discount: adjustmentFromColumns(row.discount_type, row.discount_value),
    charges,
    subtotalMinor: priced.subtotalMinor,
    discountMinor: priced.discountMinor,
    discountedSubtotalMinor: priced.discountedSubtotalMinor,
    chargesTotalMinor: priced.chargesTotalMinor,
    taxRateBasisPoints: priced.taxRateBasisPoints,
    taxMinor: priced.taxMinor,
    totalMinor: priced.totalMinor,
    amountPaidMinor: totals.paidMinor,
    amountRefundedMinor: totals.refundedMinor,
    balanceMinor: computeOrderBalanceMinor(row.status, priced.totalMinor, totals.netPaidMinor),
    paymentStatus: computeOrderPaymentStatus(row.status, totals.paidMinor, totals.refundedMinor),
    payments,
    refunds,
    items,
    statusHistory,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    heldAt: row.held_at,
    cancelledAt: row.cancelled_at,
    completedAt: row.completed_at,
  };
}

export function insertStatusHistory(
  database: SqliteDatabase,
  orderId: string,
  fromStatus: OrderStatus | null,
  toStatus: OrderStatus,
  actorId: string,
  changedAt: string,
  note: string | null = null,
): void {
  database
    .prepare(
      `INSERT INTO order_status_history (
        order_id, from_status, to_status, changed_by_user_id, note, changed_at
      ) VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(orderId, fromStatus, toStatus, actorId, note, changedAt);
}

function assertNoNetPayments(database: SqliteDatabase, orderId: string, action: string): void {
  if (getOrderPaymentTotals(database, orderId).netPaidMinor > 0) {
    throw new ServiceError(
      409,
      "order_has_payments",
      `Order has recorded payments; refund them before ${action}`,
    );
  }
}

export function requireEditableOrder(database: SqliteDatabase, orderId: string): OrderRow {
  const row = requireOrderRow(database, orderId);
  if (row.status !== "open") {
    throw new ServiceError(
      409,
      "order_not_editable",
      `Order cannot be edited in status ${row.status}`,
    );
  }
  assertNoNetPayments(database, orderId, "editing");
  return row;
}

function requireTransition(row: OrderRow, allowed: readonly OrderStatus[], action: string): void {
  if (!allowed.includes(row.status)) {
    throw new ServiceError(
      409,
      "invalid_order_state",
      `Cannot ${action} an order in status ${row.status}`,
    );
  }
}

export function createOrder(
  database: SqliteDatabase,
  input: unknown,
  context: OrderMutationContext,
): Order {
  const parsed = parseCreateOrderInput(input);
  const settings = getAppSettings(database);
  const taxRateBps = percentToBasisPoints(settings.taxRate);
  const timestamp = (context.now ?? new Date()).toISOString();
  const orderId = randomUUID();

  database.transaction(() => {
    if (parsed.tableId !== null) {
      if (parsed.orderType !== "dine_in") {
        throw new ValidationError([
          { field: "tableId", message: "Tables can only be assigned to dine-in orders" },
        ]);
      }
      requireAssignableTable(database, parsed.tableId);
      assertTableFree(database, parsed.tableId);
    }
    if (parsed.customerId !== null) requireAssignableCustomer(database, parsed.customerId);

    const next = database
      .prepare("SELECT COALESCE(MAX(order_number), 0) + 1 AS next FROM orders")
      .get() as { next: number };

    database
      .prepare(
        `INSERT INTO orders (
          id, order_number, order_type, status, table_id, customer_id, notes,
          discount_type, discount_value, subtotal_minor, discount_minor, charges_total_minor,
          tax_enabled, tax_rate_bps, tax_minor, total_minor,
          created_by_user_id, created_at, updated_at
        ) VALUES (?, ?, ?, 'open', ?, ?, ?, NULL, 0, 0, 0, 0, ?, ?, 0, 0, ?, ?, ?)`,
      )
      .run(
        orderId,
        next.next,
        parsed.orderType,
        parsed.tableId,
        parsed.customerId,
        parsed.notes,
        settings.taxEnabled ? 1 : 0,
        taxRateBps,
        context.actor.id,
        timestamp,
        timestamp,
      );

    insertStatusHistory(database, orderId, null, "open", context.actor.id, timestamp);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "order.created",
      entityType: "order",
      entityId: orderId,
      metadata: {
        orderNumber: next.next,
        orderType: parsed.orderType,
        ...(parsed.tableId ? { tableId: parsed.tableId } : {}),
        ...(parsed.customerId ? { customerId: parsed.customerId } : {}),
      },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return buildOrder(database, orderId);
}

export function getOrder(database: SqliteDatabase, orderId: string): Order {
  requireOrderRow(database, orderId);
  return buildOrder(database, orderId);
}

export function listOrders(database: SqliteDatabase, rawQuery: unknown): OrderSummary[] {
  const query: OrderListQuery = parseOrderListQuery(rawQuery);
  const conditions: string[] = [];
  const parameters: string[] = [];

  if (query.status) {
    conditions.push("o.status = ?");
    parameters.push(query.status);
  }
  if (query.orderType) {
    conditions.push("o.order_type = ?");
    parameters.push(query.orderType);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const rows = database
    .prepare(
      `SELECT o.*, (
        SELECT COUNT(*) FROM order_items i WHERE i.order_id = o.id
      ) AS item_count,
      (SELECT name FROM dining_tables t WHERE t.id = o.table_id) AS table_name,
      (SELECT name FROM customers c WHERE c.id = o.customer_id) AS customer_name,
      COALESCE((
        SELECT SUM(p.amount_minor) FROM order_payments p WHERE p.order_id = o.id
      ), 0) AS paid_minor,
      COALESCE((
        SELECT SUM(r.amount_minor) FROM order_refunds r WHERE r.order_id = o.id
      ), 0) AS refunded_minor
       FROM orders o ${where}
       ORDER BY o.order_number DESC`,
    )
    .all(...parameters) as Array<
    OrderRow & {
      item_count: number;
      table_name: string | null;
      customer_name: string | null;
      paid_minor: number;
      refunded_minor: number;
    }
  >;

  return rows.map((row) => ({
    id: row.id,
    orderNumber: row.order_number,
    orderType: row.order_type,
    status: row.status,
    tableId: row.table_id,
    tableName: row.table_name,
    customerId: row.customer_id,
    customerName: row.customer_name,
    couponId: row.coupon_id,
    couponCode: row.coupon_code,
    notes: row.notes,
    itemCount: row.item_count,
    subtotalMinor: row.subtotal_minor,
    discountMinor: row.discount_minor,
    chargesTotalMinor: row.charges_total_minor,
    taxMinor: row.tax_minor,
    totalMinor: row.total_minor,
    amountPaidMinor: row.paid_minor,
    amountRefundedMinor: row.refunded_minor,
    balanceMinor: computeOrderBalanceMinor(
      row.status,
      row.total_minor,
      row.paid_minor - row.refunded_minor,
    ),
    paymentStatus: computeOrderPaymentStatus(row.status, row.paid_minor, row.refunded_minor),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    heldAt: row.held_at,
  }));
}

export function updateOrder(
  database: SqliteDatabase,
  orderId: string,
  input: unknown,
  context: OrderMutationContext,
): Order {
  const patch = parseUpdateOrderInput(input);
  const timestamp = (context.now ?? new Date()).toISOString();

  database.transaction(() => {
    const row = requireEditableOrder(database, orderId);
    if (patch.discount !== undefined && row.coupon_code !== null) {
      throw new ServiceError(
        409,
        "coupon_applied",
        "Remove the coupon before changing the discount",
      );
    }
    const nextOrderType = patch.orderType ?? row.order_type;
    const nextCustomerId = patch.customerId !== undefined ? patch.customerId : row.customer_id;
    if (
      patch.customerId !== undefined &&
      patch.customerId !== null &&
      patch.customerId !== row.customer_id
    ) {
      requireAssignableCustomer(database, patch.customerId);
    }
    let nextTableId = patch.tableId !== undefined ? patch.tableId : row.table_id;
    if (
      patch.orderType !== undefined &&
      patch.orderType !== "dine_in" &&
      patch.tableId === undefined
    ) {
      nextTableId = null;
    }
    if (nextTableId !== null) {
      if (nextOrderType !== "dine_in") {
        throw new ValidationError([
          { field: "tableId", message: "Tables can only be assigned to dine-in orders" },
        ]);
      }
      if (nextTableId !== row.table_id) {
        requireAssignableTable(database, nextTableId);
        assertTableFree(database, nextTableId, orderId);
      }
    }
    let discountType = row.discount_type;
    let discountValue = row.discount_value;

    if (patch.discount !== undefined) {
      if (patch.discount === null) {
        discountType = null;
        discountValue = 0;
      } else {
        const columns = adjustmentToColumns(patch.discount);
        discountType = columns.type;
        discountValue = columns.value;
      }
    }

    if (patch.charges !== undefined) {
      database.prepare("DELETE FROM order_charges WHERE order_id = ?").run(orderId);
      const insert = database.prepare(
        `INSERT INTO order_charges (
          id, order_id, name, charge_type, charge_value, taxable, sort_order, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      patch.charges.forEach((charge, index) => {
        const columns = adjustmentToColumns(charge.adjustment);
        insert.run(
          randomUUID(),
          orderId,
          charge.name,
          columns.type,
          columns.value,
          charge.taxable ? 1 : 0,
          index,
          timestamp,
          timestamp,
        );
      });
    }

    database
      .prepare(
        `UPDATE orders SET
          order_type = ?, table_id = ?, customer_id = ?, notes = ?, discount_type = ?,
          discount_value = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        nextOrderType,
        nextTableId,
        nextCustomerId,
        patch.notes ?? row.notes,
        discountType,
        discountValue,
        timestamp,
        orderId,
      );

    recalculateOrderTotals(database, orderId, timestamp);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "order.updated",
      entityType: "order",
      entityId: orderId,
      metadata: { orderNumber: row.order_number, changed: Object.keys(patch) },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return buildOrder(database, orderId);
}

export function holdOrder(
  database: SqliteDatabase,
  orderId: string,
  context: OrderMutationContext,
): Order {
  const timestamp = (context.now ?? new Date()).toISOString();

  database.transaction(() => {
    const row = requireOrderRow(database, orderId);
    requireTransition(row, ["open"], "hold");
    assertNoNetPayments(database, orderId, "holding");
    database
      .prepare("UPDATE orders SET status = 'held', held_at = ?, updated_at = ? WHERE id = ?")
      .run(timestamp, timestamp, orderId);
    insertStatusHistory(database, orderId, row.status, "held", context.actor.id, timestamp);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "order.held",
      entityType: "order",
      entityId: orderId,
      metadata: { orderNumber: row.order_number },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return buildOrder(database, orderId);
}

export function resumeOrder(
  database: SqliteDatabase,
  orderId: string,
  context: OrderMutationContext,
): Order {
  const timestamp = (context.now ?? new Date()).toISOString();

  database.transaction(() => {
    const row = requireOrderRow(database, orderId);
    requireTransition(row, ["held"], "resume");
    database
      .prepare("UPDATE orders SET status = 'open', held_at = NULL, updated_at = ? WHERE id = ?")
      .run(timestamp, orderId);
    insertStatusHistory(database, orderId, row.status, "open", context.actor.id, timestamp);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "order.resumed",
      entityType: "order",
      entityId: orderId,
      metadata: { orderNumber: row.order_number },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return buildOrder(database, orderId);
}

export function cancelOrder(
  database: SqliteDatabase,
  orderId: string,
  input: unknown,
  context: OrderMutationContext,
): Order {
  const parsed = parseCancelOrderInput(input);
  const timestamp = (context.now ?? new Date()).toISOString();

  database.transaction(() => {
    const row = requireOrderRow(database, orderId);
    requireTransition(row, ["open", "held"], "cancel");
    assertNoNetPayments(database, orderId, "cancelling");
    database
      .prepare(
        "UPDATE orders SET status = 'cancelled', cancelled_at = ?, updated_at = ? WHERE id = ?",
      )
      .run(timestamp, timestamp, orderId);
    insertStatusHistory(
      database,
      orderId,
      row.status,
      "cancelled",
      context.actor.id,
      timestamp,
      parsed.reason ?? null,
    );
    recordAuditEvent(database, {
      actor: context.actor,
      action: "order.cancelled",
      entityType: "order",
      entityId: orderId,
      metadata: {
        orderNumber: row.order_number,
        ...(parsed.reason ? { reason: parsed.reason } : {}),
      },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return buildOrder(database, orderId);
}

export function addOrderItem(
  database: SqliteDatabase,
  orderId: string,
  input: unknown,
  context: OrderMutationContext,
): Order {
  const parsed = parseAddOrderItemInput(input);
  const timestamp = (context.now ?? new Date()).toISOString();
  const itemId = randomUUID();

  database.transaction(() => {
    const row = requireEditableOrder(database, orderId);
    const resolved = resolveCatalogItem(
      database,
      parsed.productId,
      parsed.variantId,
      parsed.addons,
    );
    const nextSort = (
      database
        .prepare(
          "SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM order_items WHERE order_id = ?",
        )
        .get(orderId) as { next: number }
    ).next;

    database
      .prepare(
        `INSERT INTO order_items (
          id, order_id, product_id, product_name, variant_id, variant_name,
          unit_price_minor, quantity, notes, sort_order, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        itemId,
        orderId,
        parsed.productId,
        resolved.productName,
        resolved.variantId,
        resolved.variantName,
        resolved.unitPriceMinor,
        parsed.quantity,
        parsed.notes,
        nextSort,
        timestamp,
        timestamp,
      );

    const insertAddon = database.prepare(
      `INSERT INTO order_item_addons (
        id, order_item_id, addon_id, addon_name, price_minor, quantity,
        sort_order, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    resolved.addons.forEach((addon, index) => {
      insertAddon.run(
        randomUUID(),
        itemId,
        addon.addonId,
        addon.addonName,
        addon.priceMinor,
        addon.quantity,
        index,
        timestamp,
        timestamp,
      );
    });

    recalculateOrderTotals(database, orderId, timestamp);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "order.item_added",
      entityType: "order",
      entityId: orderId,
      metadata: {
        orderNumber: row.order_number,
        itemId,
        productId: parsed.productId,
        quantity: parsed.quantity,
      },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return buildOrder(database, orderId);
}

export function updateOrderItem(
  database: SqliteDatabase,
  orderId: string,
  itemId: string,
  input: unknown,
  context: OrderMutationContext,
): Order {
  const patch = parseUpdateOrderItemInput(input);
  const timestamp = (context.now ?? new Date()).toISOString();

  database.transaction(() => {
    const row = requireEditableOrder(database, orderId);
    const item = database
      .prepare("SELECT * FROM order_items WHERE id = ? AND order_id = ?")
      .get(itemId, orderId) as OrderItemRow | undefined;
    if (!item) throw new ServiceError(404, "order_item_not_found", "Order item not found");

    if (patch.addons !== undefined) {
      const product = item.product_id ? getProductById(database, item.product_id) : undefined;
      if (!product || !product.active) {
        throw new ValidationError([
          { field: "addons", message: "Product is not available for add-on changes" },
        ]);
      }
      const issues: ValidationIssue[] = [];
      const addons = resolveAddonSelections(database, product.addonGroupIds, patch.addons, issues);
      if (issues.length > 0) throw new ValidationError(issues);

      database.prepare("DELETE FROM order_item_addons WHERE order_item_id = ?").run(itemId);
      const insertAddon = database.prepare(
        `INSERT INTO order_item_addons (
          id, order_item_id, addon_id, addon_name, price_minor, quantity,
          sort_order, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      addons.forEach((addon, index) => {
        insertAddon.run(
          randomUUID(),
          itemId,
          addon.addonId,
          addon.addonName,
          addon.priceMinor,
          addon.quantity,
          index,
          timestamp,
          timestamp,
        );
      });
    }

    database
      .prepare("UPDATE order_items SET quantity = ?, notes = ?, updated_at = ? WHERE id = ?")
      .run(patch.quantity ?? item.quantity, patch.notes ?? item.notes, timestamp, itemId);

    recalculateOrderTotals(database, orderId, timestamp);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "order.item_updated",
      entityType: "order",
      entityId: orderId,
      metadata: { orderNumber: row.order_number, itemId, changed: Object.keys(patch) },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return buildOrder(database, orderId);
}

export function removeOrderItem(
  database: SqliteDatabase,
  orderId: string,
  itemId: string,
  context: OrderMutationContext,
): Order {
  const timestamp = (context.now ?? new Date()).toISOString();

  database.transaction(() => {
    const row = requireEditableOrder(database, orderId);
    const item = database
      .prepare("SELECT * FROM order_items WHERE id = ? AND order_id = ?")
      .get(itemId, orderId) as OrderItemRow | undefined;
    if (!item) throw new ServiceError(404, "order_item_not_found", "Order item not found");

    database.prepare("DELETE FROM order_items WHERE id = ? AND order_id = ?").run(itemId, orderId);
    recalculateOrderTotals(database, orderId, timestamp);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "order.item_removed",
      entityType: "order",
      entityId: orderId,
      metadata: { orderNumber: row.order_number, itemId },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return buildOrder(database, orderId);
}
