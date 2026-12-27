import { ValidationError, type ValidationIssue } from "./errors";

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

export interface PaymentStatusInput {
  orderStatus: string;
  amountPaidMinor: number;
  amountRefundedMinor: number;
}

export function derivePaymentStatus(input: PaymentStatusInput): PaymentStatus {
  const netPaid = input.amountPaidMinor - input.amountRefundedMinor;
  if (input.amountRefundedMinor > 0) {
    return netPaid > 0 ? "partially_refunded" : "refunded";
  }
  if (input.orderStatus === "completed") return "paid";
  if (input.amountPaidMinor > 0) return "partial";
  return "unpaid";
}

export interface PaymentMethod {
  id: string;
  name: string;
  kind: PaymentMethodKind;
  active: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentMethodInput {
  name: string;
  kind: PaymentMethodKind;
  active: boolean;
  sortOrder: number;
}

export type PaymentMethodPatch = Partial<PaymentMethodInput>;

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

export interface CreatePaymentInput {
  methodId: string;
  amountMinor?: number;
  tenderedMinor?: number;
  reference: string;
}

export interface CreateRefundInput {
  methodId: string;
  amountMinor: number;
  reason: string;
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
): void {
  for (const key of Object.keys(data)) {
    if (!allowed.has(key)) issues.push({ field: key, message: "Unknown field" });
  }
}

function finish<T>(result: T, issues: ValidationIssue[]): T {
  if (issues.length > 0) throw new ValidationError(issues);
  return result;
}

function validateName(value: unknown, issues: ValidationIssue[]): string | undefined {
  if (typeof value !== "string") {
    issues.push({ field: "name", message: "Must be a string" });
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > 80) {
    issues.push({ field: "name", message: "Must be between 1 and 80 characters" });
    return undefined;
  }
  return trimmed;
}

function validateKind(value: unknown, issues: ValidationIssue[]): PaymentMethodKind | undefined {
  if (typeof value !== "string" || !(PAYMENT_METHOD_KINDS as readonly string[]).includes(value)) {
    issues.push({ field: "kind", message: "Must be one of: cash, card, custom" });
    return undefined;
  }
  return value as PaymentMethodKind;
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

function validateBoolean(
  value: unknown,
  field: string,
  issues: ValidationIssue[],
): boolean | undefined {
  if (typeof value !== "boolean") {
    issues.push({ field, message: "Must be a boolean" });
    return undefined;
  }
  return value;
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

function validateOptionalText(
  value: unknown,
  field: string,
  issues: ValidationIssue[],
  maxLength: number,
): string | undefined {
  if (value === undefined) return "";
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

const METHOD_KEYS = new Set(["name", "kind", "active", "sortOrder"]);

export function parsePaymentMethodInput(input: unknown): PaymentMethodInput {
  const data = requireRecord(input, "paymentMethod");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, METHOD_KEYS, issues);

  const name = validateName(data.name, issues);
  const kind = validateKind(data.kind, issues);
  const active = data.active === undefined ? true : validateBoolean(data.active, "active", issues);
  const sortOrder =
    data.sortOrder === undefined
      ? 0
      : validateInteger(data.sortOrder, "sortOrder", issues, 0, 1_000_000);

  return finish(
    {
      name: name as string,
      kind: kind as PaymentMethodKind,
      active: active as boolean,
      sortOrder: sortOrder as number,
    },
    issues,
  );
}

export function parseUpdatePaymentMethodInput(input: unknown): PaymentMethodPatch {
  const data = requireRecord(input, "paymentMethod");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, METHOD_KEYS, issues);
  if (Object.keys(data).length === 0) {
    issues.push({ field: "paymentMethod", message: "At least one field is required" });
  }

  const patch: PaymentMethodPatch = {};
  if ("name" in data) {
    const name = validateName(data.name, issues);
    if (name !== undefined) patch.name = name;
  }
  if ("kind" in data) {
    const kind = validateKind(data.kind, issues);
    if (kind !== undefined) patch.kind = kind;
  }
  if ("active" in data) {
    const active = validateBoolean(data.active, "active", issues);
    if (active !== undefined) patch.active = active;
  }
  if ("sortOrder" in data) {
    const sortOrder = validateInteger(data.sortOrder, "sortOrder", issues, 0, 1_000_000);
    if (sortOrder !== undefined) patch.sortOrder = sortOrder;
  }
  return finish(patch, issues);
}

export function parseCreatePaymentInput(input: unknown): CreatePaymentInput {
  const data = requireRecord(input, "payment");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(
    data,
    new Set(["methodId", "amountMinor", "tenderedMinor", "reference"]),
    issues,
  );

  const methodId = validateId(data.methodId, "methodId", issues);
  let amountMinor: number | undefined;
  if (data.amountMinor !== undefined) {
    amountMinor = validateInteger(data.amountMinor, "amountMinor", issues, 1, 1_000_000_000);
  }
  let tenderedMinor: number | undefined;
  if (data.tenderedMinor !== undefined) {
    tenderedMinor = validateInteger(data.tenderedMinor, "tenderedMinor", issues, 1, 1_000_000_000);
  }
  if (
    data.amountMinor === undefined &&
    data.tenderedMinor === undefined &&
    !issues.some((issue) => issue.field === "amountMinor" || issue.field === "tenderedMinor")
  ) {
    issues.push({
      field: "payment",
      message: "amountMinor or tenderedMinor is required",
    });
  }
  if (amountMinor !== undefined && tenderedMinor !== undefined && tenderedMinor < amountMinor) {
    issues.push({
      field: "tenderedMinor",
      message: "Tendered amount must cover the payment amount",
    });
  }
  const reference = validateOptionalText(data.reference, "reference", issues, 200);

  return finish(
    {
      methodId: methodId as string,
      ...(amountMinor !== undefined ? { amountMinor } : {}),
      ...(tenderedMinor !== undefined ? { tenderedMinor } : {}),
      reference: reference as string,
    },
    issues,
  );
}

export function parseCreateRefundInput(input: unknown): CreateRefundInput {
  const data = requireRecord(input, "refund");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, new Set(["methodId", "amountMinor", "reason"]), issues);

  const methodId = validateId(data.methodId, "methodId", issues);
  const amountMinor = validateInteger(data.amountMinor, "amountMinor", issues, 1, 1_000_000_000);
  const reason = validateOptionalText(data.reason, "reason", issues, 300);

  return finish(
    {
      methodId: methodId as string,
      amountMinor: amountMinor as number,
      reason: reason as string,
    },
    issues,
  );
}
