import type {
  OrderPayment,
  OrderRefund,
  PaymentMethodKind,
  PaymentStatus,
} from "../../../shared/payments";
import { derivePaymentStatus } from "../../../shared/payments";
import type { OrderStatus } from "../../../shared/orders";
import type { SqliteDatabase } from "../../db/connection";

export interface OrderPaymentTotals {
  paidMinor: number;
  refundedMinor: number;
  netPaidMinor: number;
}

interface OrderPaymentRow {
  id: string;
  order_id: string;
  method_id: string | null;
  method_name: string;
  method_kind: PaymentMethodKind;
  amount_minor: number;
  tendered_minor: number;
  change_minor: number;
  reference: string;
  created_at: string;
}

interface OrderRefundRow {
  id: string;
  order_id: string;
  method_id: string | null;
  method_name: string;
  method_kind: PaymentMethodKind;
  amount_minor: number;
  reason: string;
  created_by_user_id: string | null;
  created_at: string;
}

export function getOrderPaymentTotals(
  database: SqliteDatabase,
  orderId: string,
): OrderPaymentTotals {
  const payments = database
    .prepare("SELECT COALESCE(SUM(amount_minor), 0) AS paid FROM order_payments WHERE order_id = ?")
    .get(orderId) as { paid: number };
  const refunds = database
    .prepare(
      "SELECT COALESCE(SUM(amount_minor), 0) AS refunded FROM order_refunds WHERE order_id = ?",
    )
    .get(orderId) as { refunded: number };

  return {
    paidMinor: payments.paid,
    refundedMinor: refunds.refunded,
    netPaidMinor: payments.paid - refunds.refunded,
  };
}

export function listOrderPayments(database: SqliteDatabase, orderId: string): OrderPayment[] {
  const rows = database
    .prepare("SELECT * FROM order_payments WHERE order_id = ? ORDER BY created_at ASC, id ASC")
    .all(orderId) as OrderPaymentRow[];
  return rows.map((row) => ({
    id: row.id,
    methodId: row.method_id,
    methodName: row.method_name,
    methodKind: row.method_kind,
    amountMinor: row.amount_minor,
    tenderedMinor: row.tendered_minor,
    changeMinor: row.change_minor,
    reference: row.reference,
    createdAt: row.created_at,
  }));
}

export function listOrderRefunds(database: SqliteDatabase, orderId: string): OrderRefund[] {
  const rows = database
    .prepare("SELECT * FROM order_refunds WHERE order_id = ? ORDER BY created_at ASC, id ASC")
    .all(orderId) as OrderRefundRow[];
  return rows.map((row) => ({
    id: row.id,
    methodId: row.method_id,
    methodName: row.method_name,
    methodKind: row.method_kind,
    amountMinor: row.amount_minor,
    reason: row.reason,
    createdByUserId: row.created_by_user_id,
    createdAt: row.created_at,
  }));
}

export function computeOrderBalanceMinor(
  status: OrderStatus,
  totalMinor: number,
  netPaidMinor: number,
): number {
  if (status === "completed" || status === "cancelled") return 0;
  return Math.max(totalMinor - netPaidMinor, 0);
}

export function computeOrderPaymentStatus(
  status: OrderStatus,
  amountPaidMinor: number,
  amountRefundedMinor: number,
): PaymentStatus {
  return derivePaymentStatus({
    orderStatus: status,
    amountPaidMinor,
    amountRefundedMinor,
  });
}
