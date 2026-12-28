import { ValidationError, type ValidationIssue } from "./errors";
import type { Adjustment } from "./pricing";

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  notes: string;
  active: boolean;
  loyaltyPoints: number;
  completedOrdersCount: number;
  totalSpentMinor: number;
  lastOrderAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LoyaltyEntry {
  id: string;
  customerId: string;
  orderId: string | null;
  points: number;
  reason: string;
  createdByUserId: string | null;
  createdAt: string;
}

export interface CustomerDetail extends Customer {
  loyaltyEntries: LoyaltyEntry[];
}

export interface CustomerInput {
  name: string;
  phone: string;
  email: string;
  notes: string;
  active: boolean;
}

export type CustomerPatch = Partial<CustomerInput>;

export interface CustomerListQuery {
  search?: string;
  active?: boolean;
}

export interface LoyaltyAdjustmentInput {
  points: number;
  reason: string;
}

export interface Coupon {
  id: string;
  code: string;
  adjustment: Adjustment;
  minSubtotalMinor: number;
  maxUses: number | null;
  active: boolean;
  uses: number;
  createdAt: string;
  updatedAt: string;
}

export interface CouponInput {
  code: string;
  adjustment: Adjustment;
  minSubtotalMinor: number;
  maxUses: number | null;
  active: boolean;
}

export interface ApplyCouponInput {
  code: string;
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

function validateName(
  value: unknown,
  field: string,
  issues: ValidationIssue[],
): string | undefined {
  if (typeof value !== "string") {
    issues.push({ field, message: "Must be a string" });
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > 80) {
    issues.push({ field, message: "Must be between 1 and 80 characters" });
    return undefined;
  }
  return trimmed;
}

function validatePhone(
  value: unknown,
  field: string,
  issues: ValidationIssue[],
): string | undefined {
  if (typeof value !== "string") {
    issues.push({ field, message: "Must be a string" });
    return undefined;
  }
  const normalized = normalizePhone(value);
  if (!normalized) {
    issues.push({ field, message: "Must be a valid phone number" });
    return undefined;
  }
  return normalized;
}

function validateEmail(
  value: unknown,
  field: string,
  issues: ValidationIssue[],
): string | undefined {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") {
    issues.push({ field, message: "Must be a string" });
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed === "") return "";
  if (trimmed.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    issues.push({ field, message: "Must be a valid email address" });
    return undefined;
  }
  return trimmed;
}

function validateNotes(
  value: unknown,
  field: string,
  issues: ValidationIssue[],
  maxLength: number,
): string | undefined {
  if (value === undefined || value === null) return "";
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

export function normalizePhone(value: string): string | null {
  const compact = value.trim().replace(/[\s().-]/g, "");
  if (!/^\+?\d{3,20}$/.test(compact)) return null;
  return compact;
}

export function normalizeCouponCode(value: string): string | null {
  const normalized = value.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]{1,31}$/.test(normalized)) return null;
  return normalized;
}

const CUSTOMER_KEYS = new Set(["name", "phone", "email", "notes", "active"]);

export function parseCustomerInput(input: unknown): CustomerInput {
  const data = requireRecord(input, "customer");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, CUSTOMER_KEYS, issues);

  const name = validateName(data.name, "name", issues);
  const phone = validatePhone(data.phone, "phone", issues);
  const email = validateEmail(data.email, "email", issues);
  const notes = validateNotes(data.notes, "notes", issues, 500);
  const active = data.active === undefined ? true : validateBoolean(data.active, "active", issues);

  return finish(
    {
      name: name as string,
      phone: phone as string,
      email: email as string,
      notes: notes as string,
      active: active as boolean,
    },
    issues,
  );
}

export function parseUpdateCustomerInput(input: unknown): CustomerPatch {
  const data = requireRecord(input, "customer");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, CUSTOMER_KEYS, issues);
  if (Object.keys(data).length === 0) {
    issues.push({ field: "customer", message: "At least one field is required" });
  }

  const patch: CustomerPatch = {};
  if ("name" in data) {
    const name = validateName(data.name, "name", issues);
    if (name !== undefined) patch.name = name;
  }
  if ("phone" in data) {
    const phone = validatePhone(data.phone, "phone", issues);
    if (phone !== undefined) patch.phone = phone;
  }
  if ("email" in data) {
    const email = validateEmail(data.email, "email", issues);
    if (email !== undefined) patch.email = email;
  }
  if ("notes" in data) {
    const notes = validateNotes(data.notes, "notes", issues, 500);
    if (notes !== undefined) patch.notes = notes;
  }
  if ("active" in data) {
    const active = validateBoolean(data.active, "active", issues);
    if (active !== undefined) patch.active = active;
  }
  return finish(patch, issues);
}

export function parseCustomerListQuery(raw: unknown): CustomerListQuery {
  if (!isRecord(raw)) return {};
  const issues: ValidationIssue[] = [];
  const query: CustomerListQuery = {};

  if (raw.search !== undefined) {
    if (typeof raw.search !== "string") {
      issues.push({ field: "search", message: "Must be a single string" });
    } else if (raw.search.trim()) {
      if (raw.search.trim().length > 100) {
        issues.push({ field: "search", message: "Must be at most 100 characters" });
      } else {
        query.search = raw.search.trim();
      }
    }
  }
  if (raw.active !== undefined) {
    if (raw.active === "true") query.active = true;
    else if (raw.active === "false") query.active = false;
    else issues.push({ field: "active", message: "Must be true or false" });
  }
  return finish(query, issues);
}

export function parseLoyaltyAdjustmentInput(input: unknown): LoyaltyAdjustmentInput {
  const data = requireRecord(input, "loyalty");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, new Set(["points", "reason"]), issues);

  let points: number | undefined;
  if (
    typeof data.points !== "number" ||
    !Number.isInteger(data.points) ||
    data.points === 0 ||
    data.points < -1_000_000 ||
    data.points > 1_000_000
  ) {
    issues.push({ field: "points", message: "Must be a non-zero integer within ±1000000" });
  } else {
    points = data.points;
  }

  let reason: string | undefined;
  if (typeof data.reason !== "string") {
    issues.push({ field: "reason", message: "Must be a string" });
  } else {
    const trimmed = data.reason.trim();
    if (trimmed.length < 1 || trimmed.length > 200) {
      issues.push({ field: "reason", message: "Must be between 1 and 200 characters" });
    } else {
      reason = trimmed;
    }
  }

  return finish({ points: points as number, reason: reason as string }, issues);
}

function parseCouponAdjustment(value: unknown, issues: ValidationIssue[]): Adjustment | undefined {
  if (!isRecord(value)) {
    issues.push({ field: "adjustment", message: "Must be an object" });
    return undefined;
  }
  if (value.type !== "fixed" && value.type !== "percent") {
    issues.push({ field: "adjustment.type", message: 'Must be "fixed" or "percent"' });
    return undefined;
  }
  if (value.type === "fixed") {
    rejectUnknownKeys(value, new Set(["type", "amountMinor"]), issues, "adjustment");
    const amountMinor = validateInteger(
      value.amountMinor,
      "adjustment.amountMinor",
      issues,
      1,
      1_000_000_000,
    );
    return amountMinor === undefined ? undefined : { type: "fixed", amountMinor };
  }
  rejectUnknownKeys(value, new Set(["type", "basisPoints"]), issues, "adjustment");
  const basisPoints = validateInteger(
    value.basisPoints,
    "adjustment.basisPoints",
    issues,
    1,
    10_000,
  );
  return basisPoints === undefined ? undefined : { type: "percent", basisPoints };
}

export function parseCouponInput(input: unknown): CouponInput {
  const data = requireRecord(input, "coupon");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(
    data,
    new Set(["code", "adjustment", "minSubtotalMinor", "maxUses", "active"]),
    issues,
  );

  let code: string | undefined;
  if (typeof data.code !== "string") {
    issues.push({ field: "code", message: "Must be a string" });
  } else {
    const normalized = normalizeCouponCode(data.code);
    if (!normalized) {
      issues.push({
        field: "code",
        message: "Use 2-32 letters, digits, dashes, or underscores",
      });
    } else {
      code = normalized;
    }
  }

  const adjustment = parseCouponAdjustment(data.adjustment, issues);
  const minSubtotalMinor =
    data.minSubtotalMinor === undefined
      ? 0
      : validateInteger(data.minSubtotalMinor, "minSubtotalMinor", issues, 0, 1_000_000_000);
  let maxUses: number | null = null;
  if (data.maxUses !== undefined && data.maxUses !== null) {
    maxUses = validateInteger(data.maxUses, "maxUses", issues, 1, 1_000_000) ?? null;
  }
  const active = data.active === undefined ? true : validateBoolean(data.active, "active", issues);

  return finish(
    {
      code: code as string,
      adjustment: adjustment as Adjustment,
      minSubtotalMinor: minSubtotalMinor as number,
      maxUses,
      active: active as boolean,
    },
    issues,
  );
}

export function parseApplyCouponInput(input: unknown): ApplyCouponInput {
  const data = requireRecord(input, "coupon");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, new Set(["code"]), issues);

  let code: string | undefined;
  if (typeof data.code !== "string") {
    issues.push({ field: "code", message: "Must be a string" });
  } else {
    const normalized = normalizeCouponCode(data.code);
    if (!normalized) {
      issues.push({
        field: "code",
        message: "Use 2-32 letters, digits, dashes, or underscores",
      });
    } else {
      code = normalized;
    }
  }
  return finish({ code: code as string }, issues);
}
