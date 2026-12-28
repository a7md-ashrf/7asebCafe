import { randomUUID } from "node:crypto";
import { ValidationError } from "../../../shared/errors";
import type { Order } from "../../../shared/orders";
import {
  parseCreatePaymentInput,
  parseCreateRefundInput,
  type CreatePaymentInput,
  type PaymentMethodKind,
} from "../../../shared/payments";
import type { SqliteDatabase } from "../../db/connection";
import { recordAuditEvent } from "../audit-log";
import { awardLoyaltyForOrder } from "../customers/loyalty-service";
import { consumeInventoryForOrder } from "../inventory/consumption-service";
import { ServiceError } from "../service-error";
import { getOrderPaymentTotals } from "./order-ledger";
import {
  buildOrder,
  insertStatusHistory,
  requireOrderRow,
  type OrderMutationContext,
} from "./order-service";

interface ActiveMethodRow {
  id: string;
  name: string;
  kind: PaymentMethodKind;
  active: number;
}

function requireActivePaymentMethod(database: SqliteDatabase, methodId: string): ActiveMethodRow {
  const row = database
    .prepare("SELECT id, name, kind, active FROM payment_methods WHERE id = ?")
    .get(methodId) as ActiveMethodRow | undefined;
  if (!row || row.active !== 1) {
    throw new ValidationError([{ field: "methodId", message: "Payment method is not available" }]);
  }
  return row;
}

interface PaymentBreakdown {
  amountMinor: number;
  tenderedMinor: number;
  changeMinor: number;
}

function assertWithinBalance(amountMinor: number, balanceMinor: number): void {
  if (amountMinor > balanceMinor) {
    throw new ServiceError(
      409,
      "payment_exceeds_balance",
      "Payment amount exceeds the remaining balance",
    );
  }
}

function cashPaymentBreakdown(parsed: CreatePaymentInput, balanceMinor: number): PaymentBreakdown {
  if (parsed.amountMinor !== undefined) {
    assertWithinBalance(parsed.amountMinor, balanceMinor);
    const tenderedMinor = parsed.tenderedMinor ?? parsed.amountMinor;
    return {
      amountMinor: parsed.amountMinor,
      tenderedMinor,
      changeMinor: tenderedMinor - parsed.amountMinor,
    };
  }
  if (parsed.tenderedMinor === undefined) {
    throw new ValidationError([
      { field: "payment", message: "amountMinor or tenderedMinor is required" },
    ]);
  }
  const amountMinor = Math.min(balanceMinor, parsed.tenderedMinor);
  return {
    amountMinor,
    tenderedMinor: parsed.tenderedMinor,
    changeMinor: parsed.tenderedMinor - amountMinor,
  };
}

function nonCashPaymentBreakdown(
  parsed: CreatePaymentInput,
  balanceMinor: number,
): PaymentBreakdown {
  if (parsed.tenderedMinor !== undefined) {
    throw new ValidationError([
      { field: "tenderedMinor", message: "Only cash payments accept a tendered amount" },
    ]);
  }
  if (parsed.amountMinor === undefined) {
    throw new ValidationError([
      { field: "amountMinor", message: "amountMinor is required for non-cash payments" },
    ]);
  }
  assertWithinBalance(parsed.amountMinor, balanceMinor);
  return {
    amountMinor: parsed.amountMinor,
    tenderedMinor: parsed.amountMinor,
    changeMinor: 0,
  };
}

function resolvePaymentBreakdown(
  methodKind: PaymentMethodKind,
  parsed: CreatePaymentInput,
  balanceMinor: number,
): PaymentBreakdown {
  return methodKind === "cash"
    ? cashPaymentBreakdown(parsed, balanceMinor)
    : nonCashPaymentBreakdown(parsed, balanceMinor);
}

export function recordOrderPayment(
  database: SqliteDatabase,
  orderId: string,
  input: unknown,
  context: OrderMutationContext,
): Order {
  const parsed = parseCreatePaymentInput(input);
  const timestamp = (context.now ?? new Date()).toISOString();
  const paymentId = randomUUID();

  database.transaction(() => {
    const order = requireOrderRow(database, orderId);
    if (order.status !== "open") {
      throw new ServiceError(
        409,
        "order_not_payable",
        `Order cannot accept payments in status ${order.status}`,
      );
    }

    const method = requireActivePaymentMethod(database, parsed.methodId);
    const totals = getOrderPaymentTotals(database, orderId);
    const balanceMinor = order.total_minor - totals.netPaidMinor;
    if (balanceMinor <= 0) {
      throw new ServiceError(409, "order_has_no_balance", "Order has no balance due");
    }

    const { amountMinor, tenderedMinor, changeMinor } = resolvePaymentBreakdown(
      method.kind,
      parsed,
      balanceMinor,
    );

    database
      .prepare(
        `INSERT INTO order_payments (
          id, order_id, method_id, method_name, method_kind,
          amount_minor, tendered_minor, change_minor, reference,
          created_by_user_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        paymentId,
        orderId,
        method.id,
        method.name,
        method.kind,
        amountMinor,
        tenderedMinor,
        changeMinor,
        parsed.reference,
        context.actor.id,
        timestamp,
      );

    const newNetPaidMinor = totals.netPaidMinor + amountMinor;
    const completed = order.total_minor - newNetPaidMinor === 0;
    let loyaltyPointsAwarded = 0;
    if (completed) {
      database
        .prepare(
          "UPDATE orders SET status = 'completed', completed_at = ?, updated_at = ? WHERE id = ?",
        )
        .run(timestamp, timestamp, orderId);
      insertStatusHistory(database, orderId, "open", "completed", context.actor.id, timestamp);
      loyaltyPointsAwarded = awardLoyaltyForOrder(database, orderId, timestamp, context.actor);
      consumeInventoryForOrder(database, orderId, timestamp, context.actor);
    } else {
      database.prepare("UPDATE orders SET updated_at = ? WHERE id = ?").run(timestamp, orderId);
    }

    recordAuditEvent(database, {
      actor: context.actor,
      action: "order.payment_recorded",
      entityType: "order",
      entityId: orderId,
      metadata: {
        orderNumber: order.order_number,
        paymentId,
        methodId: method.id,
        methodKind: method.kind,
        amountMinor,
        tenderedMinor,
        changeMinor,
        completed,
        ...(parsed.reference ? { reference: parsed.reference } : {}),
      },
      operationId: context.operationId,
      createdAt: timestamp,
    });

    if (completed) {
      recordAuditEvent(database, {
        actor: context.actor,
        action: "order.completed",
        entityType: "order",
        entityId: orderId,
        metadata: {
          orderNumber: order.order_number,
          totalMinor: order.total_minor,
          amountPaidMinor: totals.paidMinor + amountMinor,
          loyaltyPointsAwarded,
        },
        operationId: context.operationId,
        createdAt: timestamp,
      });
    }
  })();

  return buildOrder(database, orderId);
}

export function completeOrder(
  database: SqliteDatabase,
  orderId: string,
  context: OrderMutationContext,
): Order {
  const timestamp = (context.now ?? new Date()).toISOString();

  database.transaction(() => {
    const order = requireOrderRow(database, orderId);
    if (order.status !== "open") {
      throw new ServiceError(
        409,
        "order_not_payable",
        `Order cannot be completed in status ${order.status}`,
      );
    }
    const itemCount = database
      .prepare("SELECT COUNT(*) AS count FROM order_items WHERE order_id = ?")
      .get(orderId) as { count: number };
    if (itemCount.count === 0) {
      throw new ServiceError(409, "order_empty", "Cannot complete an order with no items");
    }

    const totals = getOrderPaymentTotals(database, orderId);
    const balanceMinor = order.total_minor - totals.netPaidMinor;
    if (balanceMinor > 0) {
      throw new ServiceError(409, "order_has_balance", "Order has an outstanding balance");
    }

    database
      .prepare(
        "UPDATE orders SET status = 'completed', completed_at = ?, updated_at = ? WHERE id = ?",
      )
      .run(timestamp, timestamp, orderId);
    insertStatusHistory(database, orderId, "open", "completed", context.actor.id, timestamp);
    const loyaltyPointsAwarded = awardLoyaltyForOrder(database, orderId, timestamp, context.actor);
    consumeInventoryForOrder(database, orderId, timestamp, context.actor);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "order.completed",
      entityType: "order",
      entityId: orderId,
      metadata: {
        orderNumber: order.order_number,
        totalMinor: order.total_minor,
        amountPaidMinor: totals.paidMinor,
        zeroTotal: order.total_minor === 0,
        loyaltyPointsAwarded,
      },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return buildOrder(database, orderId);
}

export function refundOrder(
  database: SqliteDatabase,
  orderId: string,
  input: unknown,
  context: OrderMutationContext,
): Order {
  const parsed = parseCreateRefundInput(input);
  const timestamp = (context.now ?? new Date()).toISOString();
  const refundId = randomUUID();

  database.transaction(() => {
    const order = requireOrderRow(database, orderId);
    if (order.status !== "completed" && order.status !== "open") {
      throw new ServiceError(
        409,
        "order_not_refundable",
        `Order cannot be refunded in status ${order.status}`,
      );
    }
    const method = requireActivePaymentMethod(database, parsed.methodId);
    const totals = getOrderPaymentTotals(database, orderId);
    if (parsed.amountMinor > totals.netPaidMinor) {
      throw new ServiceError(
        409,
        "refund_exceeds_paid",
        "Refund amount exceeds the net amount paid",
      );
    }

    database
      .prepare(
        `INSERT INTO order_refunds (
          id, order_id, method_id, method_name, method_kind,
          amount_minor, reason, created_by_user_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        refundId,
        orderId,
        method.id,
        method.name,
        method.kind,
        parsed.amountMinor,
        parsed.reason,
        context.actor.id,
        timestamp,
      );
    database.prepare("UPDATE orders SET updated_at = ? WHERE id = ?").run(timestamp, orderId);

    recordAuditEvent(database, {
      actor: context.actor,
      action: "order.refunded",
      entityType: "order",
      entityId: orderId,
      metadata: {
        orderNumber: order.order_number,
        refundId,
        methodId: method.id,
        methodKind: method.kind,
        amountMinor: parsed.amountMinor,
        netPaidMinor: totals.netPaidMinor - parsed.amountMinor,
        ...(parsed.reason ? { reason: parsed.reason } : {}),
      },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return buildOrder(database, orderId);
}
