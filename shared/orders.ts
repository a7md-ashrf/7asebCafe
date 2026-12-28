import { ValidationError, type ValidationIssue } from "./errors";
import type { OrderPayment, OrderRefund, PaymentStatus } from "./payments";
import type { Adjustment } from "./pricing";

export const ORDER_TYPES = ["dine_in", "takeaway", "delivery"] as const;
export type OrderType = (typeof ORDER_TYPES)[number];

export const ORDER_STATUSES = ["open", "held", "completed", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const KITCHEN_ITEM_STATUSES = ["pending", "preparing", "ready", "served"] as const;
export type KitchenItemStatus = (typeof KITCHEN_ITEM_STATUSES)[number];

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

export interface CreateOrderInput {
  orderType: OrderType;
  tableId: string | null;
  customerId: string | null;
  notes: string;
}

export interface ParsedOrderCharge {
  name: string;
  adjustment: Adjustment;
  taxable: boolean;
}

export interface UpdateOrderPatch {
  orderType?: OrderType;
  tableId?: string | null;
  customerId?: string | null;
  notes?: string;
  discount?: Adjustment | null;
  charges?: ParsedOrderCharge[];
}

export interface ParsedAddonSelection {
  addonId: string;
  quantity: number;
}

export interface AddOrderItemInput {
  productId: string;
  variantId: string | null;
  quantity: number;
  notes: string;
  addons: ParsedAddonSelection[];
}

export interface UpdateOrderItemPatch {
  quantity?: number;
  notes?: string;
  addons?: ParsedAddonSelection[];
}

export interface CancelOrderInput {
  reason?: string;
}

export interface OrderListQuery {
  status?: OrderStatus;
  orderType?: OrderType;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireRecord(input: unknown, field: string): Record<string, unknown> {
  if (!isRecord(input)) {
    throw new ValidationError([{ field, message: "Payload must be a JSON object" }]);
  }
  return input;
}

function rejectUnknownKeys(
  data: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  issues: ValidationIssue[],
  prefix = "",
): void {
  for (const key of Object.keys(data)) {
    if (!allowed.has(key)) {
      issues.push({ field: prefix ? `${prefix}.${key}` : key, message: "Unknown field" });
    }
  }
}

function finish<T>(result: T, issues: ValidationIssue[]): T {
  if (issues.length > 0) throw new ValidationError(issues);
  return result;
}

function validateInteger(
  value: unknown,
  field: string,
  issues: ValidationIssue[],
  min: number,
  max: number,
): number | undefined {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    issues.push({ field, message: `Must be an integer between ${min} and ${max}` });
    return undefined;
  }
  return value;
}

function validateNotes(
  value: unknown,
  field: string,
  issues: ValidationIssue[],
  maxLength: number,
): string | undefined {
  if (typeof value !== "string") {
    issues.push({ field, message: "Must be a string" });
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    issues.push({ field, message: `Must be at most ${maxLength} characters` });
    return undefined;
  }
  return trimmed;
}

function validateId(value: unknown, field: string, issues: ValidationIssue[]): string | undefined {
  if (typeof value !== "string") {
    issues.push({ field, message: "Must be a string" });
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > 64) {
    issues.push({ field, message: "Must be between 1 and 64 characters" });
    return undefined;
  }
  return trimmed;
}

function parseEnum<T extends string>(
  value: unknown,
  field: string,
  values: readonly T[],
  issues: ValidationIssue[],
): T | undefined {
  if (typeof value !== "string" || !(values as readonly string[]).includes(value)) {
    issues.push({ field, message: `Must be one of: ${values.join(", ")}` });
    return undefined;
  }
  return value as T;
}

function parseAdjustmentObject(
  data: Record<string, unknown>,
  field: string,
  issues: ValidationIssue[],
  extraKeys: ReadonlySet<string> = new Set(),
): Adjustment | undefined {
  const type = data.type;
  if (type !== "fixed" && type !== "percent") {
    issues.push({ field: `${field}.type`, message: 'Must be "fixed" or "percent"' });
    return undefined;
  }

  const valueKey = type === "fixed" ? "amountMinor" : "basisPoints";
  const allowed = new Set(["type", valueKey, ...extraKeys]);
  rejectUnknownKeys(data, allowed, issues, field);

  if (type === "fixed") {
    const amountMinor = validateInteger(
      data.amountMinor,
      `${field}.amountMinor`,
      issues,
      0,
      1_000_000_000,
    );
    return amountMinor === undefined ? undefined : { type: "fixed", amountMinor };
  }

  const basisPoints = validateInteger(data.basisPoints, `${field}.basisPoints`, issues, 0, 10_000);
  return basisPoints === undefined ? undefined : { type: "percent", basisPoints };
}

function parseAddonSelections(
  value: unknown,
  field: string,
  issues: ValidationIssue[],
): ParsedAddonSelection[] | undefined {
  if (!Array.isArray(value)) {
    issues.push({ field, message: "Must be an array" });
    return undefined;
  }
  if (value.length > 50) {
    issues.push({ field, message: "At most 50 add-ons are allowed" });
    return undefined;
  }

  const selections: ParsedAddonSelection[] = [];
  const seen = new Set<string>();
  value.forEach((entry, index) => {
    const prefix = `${field}[${index}]`;
    if (!isRecord(entry)) {
      issues.push({ field: prefix, message: "Each add-on selection must be an object" });
      return;
    }
    rejectUnknownKeys(entry, new Set(["addonId", "quantity"]), issues, prefix);

    const addonId = validateId(entry.addonId, `${prefix}.addonId`, issues);
    const quantity =
      entry.quantity === undefined
        ? 1
        : validateInteger(entry.quantity, `${prefix}.quantity`, issues, 1, 999);

    if (addonId) {
      if (seen.has(addonId)) {
        issues.push({ field: `${prefix}.addonId`, message: "Duplicate add-on" });
      } else {
        seen.add(addonId);
        if (quantity !== undefined) selections.push({ addonId, quantity });
      }
    }
  });
  return selections;
}

export function parseCreateOrderInput(input: unknown): CreateOrderInput {
  const data = requireRecord(input, "order");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, new Set(["orderType", "notes", "tableId", "customerId"]), issues);

  const orderType =
    data.orderType === undefined
      ? "takeaway"
      : parseEnum(data.orderType, "orderType", ORDER_TYPES, issues);
  const notes = data.notes === undefined ? "" : validateNotes(data.notes, "notes", issues, 500);
  let tableId: string | null = null;
  if (data.tableId !== undefined && data.tableId !== null) {
    tableId = validateId(data.tableId, "tableId", issues) ?? null;
  }
  let customerId: string | null = null;
  if (data.customerId !== undefined && data.customerId !== null) {
    customerId = validateId(data.customerId, "customerId", issues) ?? null;
  }

  return finish(
    { orderType: orderType as OrderType, tableId, customerId, notes: notes as string },
    issues,
  );
}

export function parseUpdateOrderInput(input: unknown): UpdateOrderPatch {
  const data = requireRecord(input, "order");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(
    data,
    new Set(["orderType", "tableId", "customerId", "notes", "discount", "charges"]),
    issues,
  );
  if (Object.keys(data).length === 0) {
    issues.push({ field: "order", message: "At least one field is required" });
  }

  const patch: UpdateOrderPatch = {};
  if ("orderType" in data) {
    const orderType = parseEnum(data.orderType, "orderType", ORDER_TYPES, issues);
    if (orderType !== undefined) patch.orderType = orderType;
  }
  if ("tableId" in data) {
    if (data.tableId === null) {
      patch.tableId = null;
    } else {
      const tableId = validateId(data.tableId, "tableId", issues);
      if (tableId !== undefined) patch.tableId = tableId;
    }
  }
  if ("customerId" in data) {
    if (data.customerId === null) {
      patch.customerId = null;
    } else {
      const customerId = validateId(data.customerId, "customerId", issues);
      if (customerId !== undefined) patch.customerId = customerId;
    }
  }
  if ("notes" in data) {
    const notes = validateNotes(data.notes, "notes", issues, 500);
    if (notes !== undefined) patch.notes = notes;
  }
  if ("discount" in data) {
    if (data.discount === null) {
      patch.discount = null;
    } else if (!isRecord(data.discount)) {
      issues.push({ field: "discount", message: "Must be an object or null" });
    } else {
      const adjustment = parseAdjustmentObject(data.discount, "discount", issues);
      if (adjustment) patch.discount = adjustment;
    }
  }
  if ("charges" in data) {
    if (!Array.isArray(data.charges)) {
      issues.push({ field: "charges", message: "Must be an array" });
    } else if (data.charges.length > 20) {
      issues.push({ field: "charges", message: "At most 20 charges are allowed" });
    } else {
      const charges: ParsedOrderCharge[] = [];
      data.charges.forEach((entry, index) => {
        const prefix = `charges[${index}]`;
        if (!isRecord(entry)) {
          issues.push({ field: prefix, message: "Each charge must be an object" });
          return;
        }
        let name: string | undefined;
        if (
          typeof entry.name !== "string" ||
          entry.name.trim().length < 1 ||
          entry.name.trim().length > 80
        ) {
          issues.push({ field: `${prefix}.name`, message: "Must be between 1 and 80 characters" });
        } else {
          name = entry.name.trim();
        }
        let taxable = true;
        if (entry.taxable !== undefined) {
          if (typeof entry.taxable !== "boolean") {
            issues.push({ field: `${prefix}.taxable`, message: "Must be a boolean" });
          } else {
            taxable = entry.taxable;
          }
        }
        const adjustment = parseAdjustmentObject(
          entry,
          prefix,
          issues,
          new Set(["name", "taxable"]),
        );
        if (name && adjustment) charges.push({ name, adjustment, taxable });
      });
      patch.charges = charges;
    }
  }

  return finish(patch, issues);
}

export function parseAddOrderItemInput(input: unknown): AddOrderItemInput {
  const data = requireRecord(input, "orderItem");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(
    data,
    new Set(["productId", "variantId", "quantity", "addons", "notes"]),
    issues,
  );

  const productId = validateId(data.productId, "productId", issues);
  let variantId: string | null | undefined = null;
  if (data.variantId !== undefined && data.variantId !== null) {
    variantId = validateId(data.variantId, "variantId", issues);
  }
  const quantity =
    data.quantity === undefined ? 1 : validateInteger(data.quantity, "quantity", issues, 1, 999);
  const notes = data.notes === undefined ? "" : validateNotes(data.notes, "notes", issues, 300);
  const addons =
    data.addons === undefined ? [] : parseAddonSelections(data.addons, "addons", issues);

  return finish(
    {
      productId: productId as string,
      variantId: variantId ?? null,
      quantity: quantity as number,
      notes: notes as string,
      addons: addons as ParsedAddonSelection[],
    },
    issues,
  );
}

export function parseUpdateOrderItemInput(input: unknown): UpdateOrderItemPatch {
  const data = requireRecord(input, "orderItem");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, new Set(["quantity", "notes", "addons"]), issues);
  if (Object.keys(data).length === 0) {
    issues.push({ field: "orderItem", message: "At least one field is required" });
  }

  const patch: UpdateOrderItemPatch = {};
  if ("quantity" in data) {
    const quantity = validateInteger(data.quantity, "quantity", issues, 1, 999);
    if (quantity !== undefined) patch.quantity = quantity;
  }
  if ("notes" in data) {
    const notes = validateNotes(data.notes, "notes", issues, 300);
    if (notes !== undefined) patch.notes = notes;
  }
  if ("addons" in data) {
    const addons = parseAddonSelections(data.addons, "addons", issues);
    if (addons !== undefined) patch.addons = addons;
  }
  return finish(patch, issues);
}

export function parseCancelOrderInput(input: unknown): CancelOrderInput {
  if (input === undefined || input === null) return {};
  const data = requireRecord(input, "order");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, new Set(["reason"]), issues);

  let reason: string | undefined;
  if (data.reason !== undefined) {
    reason = validateNotes(data.reason, "reason", issues, 200);
  }
  return finish(reason ? { reason } : {}, issues);
}

export function parseOrderListQuery(raw: unknown): OrderListQuery {
  if (!isRecord(raw)) return {};
  const issues: ValidationIssue[] = [];
  const query: OrderListQuery = {};

  if (raw.status !== undefined) {
    const status = parseEnum(raw.status, "status", ORDER_STATUSES, issues);
    if (status) query.status = status;
  }
  if (raw.orderType !== undefined) {
    const orderType = parseEnum(raw.orderType, "orderType", ORDER_TYPES, issues);
    if (orderType) query.orderType = orderType;
  }
  return finish(query, issues);
}
