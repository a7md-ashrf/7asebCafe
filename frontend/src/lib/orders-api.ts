import { apiClient, type ApiClient } from "./api-client";

export const ORDER_TYPES = ["dine_in", "takeaway", "delivery"] as const;
export type OrderType = (typeof ORDER_TYPES)[number];

export const ORDER_STATUSES = ["open", "held", "completed", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export type KitchenItemStatus = "pending" | "preparing" | "ready" | "served";

export const PAYMENT_METHOD_KINDS = ["cash", "card", "custom"] as const;
export type PaymentMethodKind = (typeof PAYMENT_METHOD_KINDS)[number];

export const PAYMENT_STATUSES = [
  "unpaid",
  "partial",
  "paid",
  "partially_refunded",
  "refunded",
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export type Adjustment =
  | { type: "fixed"; amountMinor: number }
  | { type: "percent"; basisPoints: number };

export interface OrderCharge {
  id: string;
  name: string;
  adjustment: Adjustment;
  taxable: boolean;
  sortOrder: number;
  amountMinor: number;
}

export interface OrderItemAddon {
  id: string;
  addonId: string | null;
  addonName: string;
  priceMinor: number;
  quantity: number;
  sortOrder: number;
}

export interface OrderItem {
  id: string;
  productId: string | null;
  productName: string;
  variantId: string | null;
  variantName: string | null;
  unitPriceMinor: number;
  quantity: number;
  notes: string;
  sortOrder: number;
  kitchenStatus: KitchenItemStatus;
  addons: OrderItemAddon[];
  lineSubtotalMinor: number;
}

export interface OrderStatusEvent {
  id: number;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  changedByUserId: string | null;
  note: string | null;
  changedAt: string;
}

export interface OrderPayment {
  id: string;
  methodId: string | null;
  methodName: string;
  methodKind: PaymentMethodKind;
  amountMinor: number;
  tenderedMinor: number;
  changeMinor: number;
  reference: string;
  createdAt: string;
}

export interface OrderRefund {
  id: string;
  methodId: string | null;
  methodName: string;
  methodKind: PaymentMethodKind;
  amountMinor: number;
  reason: string;
  createdByUserId: string | null;
  createdAt: string;
}

export interface Order {
  id: string;
  orderNumber: number;
  orderType: OrderType;
  status: OrderStatus;
  tableId: string | null;
  tableName: string | null;
  customerId: string | null;
  customerName: string | null;
  couponId: string | null;
  couponCode: string | null;
  notes: string;
  discount: Adjustment | null;
  charges: OrderCharge[];
  subtotalMinor: number;
  discountMinor: number;
  discountedSubtotalMinor: number;
  chargesTotalMinor: number;
  taxRateBasisPoints: number;
  taxMinor: number;
  totalMinor: number;
  amountPaidMinor: number;
  amountRefundedMinor: number;
  balanceMinor: number;
  paymentStatus: PaymentStatus;
  payments: OrderPayment[];
  refunds: OrderRefund[];
  items: OrderItem[];
  statusHistory: OrderStatusEvent[];
  createdAt: string;
  updatedAt: string;
  heldAt: string | null;
  cancelledAt: string | null;
  completedAt: string | null;
}

export interface OrderSummary {
  id: string;
  orderNumber: number;
  orderType: OrderType;
  status: OrderStatus;
  tableId: string | null;
  tableName: string | null;
  customerId: string | null;
  customerName: string | null;
  couponId: string | null;
  couponCode: string | null;
  notes: string;
  itemCount: number;
  subtotalMinor: number;
  discountMinor: number;
  chargesTotalMinor: number;
  taxMinor: number;
  totalMinor: number;
  amountPaidMinor: number;
  amountRefundedMinor: number;
  balanceMinor: number;
  paymentStatus: PaymentStatus;
  createdAt: string;
  updatedAt: string;
  heldAt: string | null;
}

export interface OrderListQuery {
  status?: OrderStatus;
  orderType?: OrderType;
}

export interface CreateOrderInput {
  orderType?: OrderType;
  tableId?: string | null;
  customerId?: string | null;
  notes?: string;
}

export type OrderChargeInput =
  | { name: string; type: "fixed"; amountMinor: number; taxable: boolean }
  | { name: string; type: "percent"; basisPoints: number; taxable: boolean };

export interface UpdateOrderInput {
  orderType?: OrderType;
  tableId?: string | null;
  customerId?: string | null;
  notes?: string;
  discount?: Adjustment | null;
  charges?: OrderChargeInput[];
}

export interface AddonSelectionInput {
  addonId: string;
  quantity?: number;
}

export interface AddOrderItemInput {
  productId: string;
  variantId?: string | null;
  quantity?: number;
  notes?: string;
  addons?: AddonSelectionInput[];
}

export interface UpdateOrderItemInput {
  quantity?: number;
  notes?: string;
  addons?: AddonSelectionInput[];
}

export interface CreatePaymentInput {
  methodId: string;
  amountMinor?: number;
  tenderedMinor?: number;
  reference?: string;
}

export interface CreateRefundInput {
  methodId: string;
  amountMinor: number;
  reason?: string;
}

function orderListQueryString(query: OrderListQuery): string {
  const params = new URLSearchParams();
  if (query.status) params.set("status", query.status);
  if (query.orderType) params.set("orderType", query.orderType);
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

function orderPath(orderId: string, suffix = ""): string {
  return `/api/orders/${encodeURIComponent(orderId)}${suffix}`;
}

export function createOrdersApi(client: ApiClient = apiClient) {
  return {
    async list(query: OrderListQuery = {}): Promise<OrderSummary[]> {
      const response = await client.request<{ orders: OrderSummary[] }>(
        `/api/orders${orderListQueryString(query)}`,
      );
      return response.orders;
    },
    async get(orderId: string): Promise<Order> {
      const response = await client.request<{ order: Order }>(orderPath(orderId));
      return response.order;
    },
    async create(input: CreateOrderInput = {}): Promise<Order> {
      const response = await client.request<{ order: Order }>("/api/orders", {
        method: "POST",
        body: input,
      });
      return response.order;
    },
    async update(orderId: string, patch: UpdateOrderInput): Promise<Order> {
      const response = await client.request<{ order: Order }>(orderPath(orderId), {
        method: "PATCH",
        body: patch,
      });
      return response.order;
    },
    async addItem(orderId: string, input: AddOrderItemInput): Promise<Order> {
      const response = await client.request<{ order: Order }>(orderPath(orderId, "/items"), {
        method: "POST",
        body: input,
      });
      return response.order;
    },
    async updateItem(orderId: string, itemId: string, patch: UpdateOrderItemInput): Promise<Order> {
      const response = await client.request<{ order: Order }>(
        orderPath(orderId, `/items/${encodeURIComponent(itemId)}`),
        { method: "PATCH", body: patch },
      );
      return response.order;
    },
    async removeItem(orderId: string, itemId: string): Promise<Order> {
      const response = await client.request<{ order: Order }>(
        orderPath(orderId, `/items/${encodeURIComponent(itemId)}`),
        { method: "DELETE" },
      );
      return response.order;
    },
    async hold(orderId: string): Promise<Order> {
      const response = await client.request<{ order: Order }>(orderPath(orderId, "/hold"), {
        method: "POST",
      });
      return response.order;
    },
    async resume(orderId: string): Promise<Order> {
      const response = await client.request<{ order: Order }>(orderPath(orderId, "/resume"), {
        method: "POST",
      });
      return response.order;
    },
    async cancel(orderId: string, reason?: string): Promise<Order> {
      const response = await client.request<{ order: Order }>(orderPath(orderId, "/cancel"), {
        method: "POST",
        body: reason ? { reason } : {},
      });
      return response.order;
    },
    async recordPayment(orderId: string, input: CreatePaymentInput): Promise<Order> {
      const response = await client.request<{ order: Order }>(orderPath(orderId, "/payments"), {
        method: "POST",
        body: input,
      });
      return response.order;
    },
    async complete(orderId: string): Promise<Order> {
      const response = await client.request<{ order: Order }>(orderPath(orderId, "/complete"), {
        method: "POST",
      });
      return response.order;
    },
    async refund(orderId: string, input: CreateRefundInput): Promise<Order> {
      const response = await client.request<{ order: Order }>(orderPath(orderId, "/refunds"), {
        method: "POST",
        body: input,
      });
      return response.order;
    },
    async applyCoupon(orderId: string, code: string): Promise<Order> {
      const response = await client.request<{ order: Order }>(orderPath(orderId, "/coupon"), {
        method: "POST",
        body: { code },
      });
      return response.order;
    },
    async removeCoupon(orderId: string): Promise<Order> {
      const response = await client.request<{ order: Order }>(orderPath(orderId, "/coupon"), {
        method: "DELETE",
      });
      return response.order;
    },
  };
}

export const ordersApi = createOrdersApi();
