import { ValidationError, type ValidationIssue } from "./errors";

export const INVENTORY_MOVEMENT_TYPES = [
  "opening",
  "purchase",
  "adjustment",
  "waste",
  "usage",
] as const;
export type InventoryMovementType = (typeof INVENTORY_MOVEMENT_TYPES)[number];

export const INVENTORY_MANUAL_MOVEMENT_TYPES = ["purchase", "adjustment", "waste"] as const;
export type ManualInventoryMovementType = (typeof INVENTORY_MANUAL_MOVEMENT_TYPES)[number];

export const INVENTORY_STOCK_STATUSES = ["ok", "low", "out"] as const;
export type InventoryStockStatus = (typeof INVENTORY_STOCK_STATUSES)[number];

export const INVENTORY_MAX_QUANTITY_MILLI = 1_000_000_000;
export const INVENTORY_MAX_RECIPE_ITEMS = 50;
export const INVENTORY_MOVEMENT_LIMIT_DEFAULT = 50;
export const INVENTORY_MOVEMENT_LIMIT_MAX = 200;

export interface Supplier {
  id: string;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  notes: string;
  active: boolean;
  itemsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierInput {
  name: string;
  contactName: string;
  phone: string;
  email: string;
  notes: string;
  active: boolean;
}

export type SupplierPatch = Partial<SupplierInput>;

export interface SupplierListQuery {
  search?: string;
  active?: boolean;
}

export interface InventoryItem {
  id: string;
  name: string;
  unit: string;
  supplierId: string | null;
  supplierName: string | null;
  stockMilli: number;
  reorderLevelMilli: number;
  active: boolean;
  notes: string;
  stockStatus: InventoryStockStatus;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryItemInput {
  name: string;
  unit: string;
  supplierId: string | null;
  reorderLevelMilli: number;
  openingStockMilli: number;
  notes: string;
  active: boolean;
}

export interface InventoryItemPatch {
  name?: string;
  unit?: string;
  supplierId?: string | null;
  reorderLevelMilli?: number;
  notes?: string;
  active?: boolean;
}

export interface InventoryListQuery {
  search?: string;
  active?: boolean;
}

export interface InventoryMovement {
  id: string;
  itemId: string;
  itemName: string;
  itemUnit: string;
  movementType: InventoryMovementType;
  quantityDeltaMilli: number;
  note: string;
  orderId: string | null;
  createdByUserId: string | null;
  createdAt: string;
}

export interface InventoryMovementInput {
  type: ManualInventoryMovementType;
  quantityMilli: number;
  note: string;
}

export interface InventoryMovementListQuery {
  itemId?: string;
  type?: InventoryMovementType;
  limit: number;
}

export interface RecipeLine {
  itemId: string;
  itemName: string;
  itemUnit: string;
  quantityMilli: number;
}

export interface ProductRecipe {
  productId: string;
  productName: string;
  productActive: boolean;
  lines: RecipeLine[];
}

export interface RecipeItemInput {
  itemId: string;
  quantityMilli: number;
}

export interface RecipeInput {
  items: RecipeItemInput[];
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

function validateRequiredText(
  value: unknown,
  field: string,
  issues: ValidationIssue[],
  min: number,
  max: number,
): string | undefined {
  if (typeof value !== "string") {
    issues.push({ field, message: "Must be a string" });
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) {
    issues.push({ field, message: `Must be between ${min} and ${max} characters` });
    return undefined;
  }
  return trimmed;
}

function validateOptionalText(
  value: unknown,
  field: string,
  issues: ValidationIssue[],
  max: number,
): string | undefined {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") {
    issues.push({ field, message: "Must be a string" });
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.length > max) {
    issues.push({ field, message: `Must be at most ${max} characters` });
    return undefined;
  }
  return trimmed;
}

function validateOptionalEmail(
  value: unknown,
  field: string,
  issues: ValidationIssue[],
): string | undefined {
  const trimmed = validateOptionalText(value, field, issues, 120);
  if (trimmed === undefined || trimmed === "") return trimmed;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    issues.push({ field, message: "Must be a valid email address" });
    return undefined;
  }
  return trimmed;
}

function validateOptionalId(
  value: unknown,
  field: string,
  issues: ValidationIssue[],
): string | null | undefined {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") {
    issues.push({ field, message: "Must be a string or null" });
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > 64) {
    issues.push({ field, message: "Must be between 1 and 64 characters" });
    return undefined;
  }
  return trimmed;
}

function parseSearchQuery(raw: unknown): { search?: string; active?: boolean } {
  if (!isRecord(raw)) return {};
  const issues: ValidationIssue[] = [];
  const query: { search?: string; active?: boolean } = {};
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

const SUPPLIER_KEYS = new Set(["name", "contactName", "phone", "email", "notes", "active"]);

export function parseSupplierInput(input: unknown): SupplierInput {
  const data = requireRecord(input, "supplier");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, SUPPLIER_KEYS, issues);

  const name = validateRequiredText(data.name, "name", issues, 1, 80);
  const contactName = validateOptionalText(data.contactName, "contactName", issues, 80);
  const phone = validateOptionalText(data.phone, "phone", issues, 40);
  const email = validateOptionalEmail(data.email, "email", issues);
  const notes = validateOptionalText(data.notes, "notes", issues, 500);
  const active = data.active === undefined ? true : validateBoolean(data.active, "active", issues);

  return finish(
    {
      name: name as string,
      contactName: contactName as string,
      phone: phone as string,
      email: email as string,
      notes: notes as string,
      active: active as boolean,
    },
    issues,
  );
}

export function parseUpdateSupplierInput(input: unknown): SupplierPatch {
  const data = requireRecord(input, "supplier");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, SUPPLIER_KEYS, issues);
  if (Object.keys(data).length === 0) {
    issues.push({ field: "supplier", message: "At least one field is required" });
  }

  const patch: SupplierPatch = {};
  if ("name" in data) {
    const name = validateRequiredText(data.name, "name", issues, 1, 80);
    if (name !== undefined) patch.name = name;
  }
  if ("contactName" in data) {
    const contactName = validateOptionalText(data.contactName, "contactName", issues, 80);
    if (contactName !== undefined) patch.contactName = contactName;
  }
  if ("phone" in data) {
    const phone = validateOptionalText(data.phone, "phone", issues, 40);
    if (phone !== undefined) patch.phone = phone;
  }
  if ("email" in data) {
    const email = validateOptionalEmail(data.email, "email", issues);
    if (email !== undefined) patch.email = email;
  }
  if ("notes" in data) {
    const notes = validateOptionalText(data.notes, "notes", issues, 500);
    if (notes !== undefined) patch.notes = notes;
  }
  if ("active" in data) {
    const active = validateBoolean(data.active, "active", issues);
    if (active !== undefined) patch.active = active;
  }
  return finish(patch, issues);
}

export function parseSupplierListQuery(raw: unknown): SupplierListQuery {
  return parseSearchQuery(raw);
}

const INVENTORY_ITEM_KEYS = new Set([
  "name",
  "unit",
  "supplierId",
  "reorderLevelMilli",
  "openingStockMilli",
  "notes",
  "active",
]);

export function parseInventoryItemInput(input: unknown): InventoryItemInput {
  const data = requireRecord(input, "item");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, INVENTORY_ITEM_KEYS, issues);

  const name = validateRequiredText(data.name, "name", issues, 1, 80);
  const unit = validateRequiredText(data.unit, "unit", issues, 1, 20);
  const supplierId = validateOptionalId(data.supplierId, "supplierId", issues) ?? null;
  const reorderLevelMilli =
    data.reorderLevelMilli === undefined
      ? 0
      : validateInteger(
          data.reorderLevelMilli,
          "reorderLevelMilli",
          issues,
          0,
          INVENTORY_MAX_QUANTITY_MILLI,
        );
  const openingStockMilli =
    data.openingStockMilli === undefined
      ? 0
      : validateInteger(
          data.openingStockMilli,
          "openingStockMilli",
          issues,
          0,
          INVENTORY_MAX_QUANTITY_MILLI,
        );
  const notes = validateOptionalText(data.notes, "notes", issues, 500);
  const active = data.active === undefined ? true : validateBoolean(data.active, "active", issues);

  return finish(
    {
      name: name as string,
      unit: unit as string,
      supplierId,
      reorderLevelMilli: reorderLevelMilli as number,
      openingStockMilli: openingStockMilli as number,
      notes: notes as string,
      active: active as boolean,
    },
    issues,
  );
}

const INVENTORY_ITEM_PATCH_KEYS = new Set([
  "name",
  "unit",
  "supplierId",
  "reorderLevelMilli",
  "notes",
  "active",
]);

export function parseUpdateInventoryItemInput(input: unknown): InventoryItemPatch {
  const data = requireRecord(input, "item");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, INVENTORY_ITEM_PATCH_KEYS, issues);
  if (Object.keys(data).length === 0) {
    issues.push({ field: "item", message: "At least one field is required" });
  }

  const patch: InventoryItemPatch = {};
  if ("name" in data) {
    const name = validateRequiredText(data.name, "name", issues, 1, 80);
    if (name !== undefined) patch.name = name;
  }
  if ("unit" in data) {
    const unit = validateRequiredText(data.unit, "unit", issues, 1, 20);
    if (unit !== undefined) patch.unit = unit;
  }
  if ("supplierId" in data) {
    const supplierId = validateOptionalId(data.supplierId, "supplierId", issues);
    if (supplierId !== undefined) patch.supplierId = supplierId;
  }
  if ("reorderLevelMilli" in data) {
    const reorderLevelMilli = validateInteger(
      data.reorderLevelMilli,
      "reorderLevelMilli",
      issues,
      0,
      INVENTORY_MAX_QUANTITY_MILLI,
    );
    if (reorderLevelMilli !== undefined) patch.reorderLevelMilli = reorderLevelMilli;
  }
  if ("notes" in data) {
    const notes = validateOptionalText(data.notes, "notes", issues, 500);
    if (notes !== undefined) patch.notes = notes;
  }
  if ("active" in data) {
    const active = validateBoolean(data.active, "active", issues);
    if (active !== undefined) patch.active = active;
  }
  return finish(patch, issues);
}

export function parseInventoryListQuery(raw: unknown): InventoryListQuery {
  return parseSearchQuery(raw);
}

function parseManualMovementType(value: unknown, issues: ValidationIssue[]) {
  if (
    typeof value !== "string" ||
    !(INVENTORY_MANUAL_MOVEMENT_TYPES as readonly string[]).includes(value)
  ) {
    issues.push({
      field: "type",
      message: `Must be one of: ${INVENTORY_MANUAL_MOVEMENT_TYPES.join(", ")}`,
    });
    return undefined;
  }
  return value as ManualInventoryMovementType;
}

export function parseInventoryMovementInput(input: unknown): InventoryMovementInput {
  const data = requireRecord(input, "movement");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, new Set(["type", "quantityMilli", "note"]), issues);

  const type = parseManualMovementType(data.type, issues);
  const rawQuantity = data.quantityMilli;
  let quantityMilli: number | undefined;
  if (
    typeof rawQuantity !== "number" ||
    !Number.isInteger(rawQuantity) ||
    rawQuantity < -INVENTORY_MAX_QUANTITY_MILLI ||
    rawQuantity > INVENTORY_MAX_QUANTITY_MILLI
  ) {
    issues.push({
      field: "quantityMilli",
      message: `Must be an integer between -${INVENTORY_MAX_QUANTITY_MILLI} and ${INVENTORY_MAX_QUANTITY_MILLI}`,
    });
  } else if (type === "adjustment" && rawQuantity === 0) {
    issues.push({ field: "quantityMilli", message: "Adjustment quantity must not be zero" });
  } else if ((type === "purchase" || type === "waste") && rawQuantity < 1) {
    issues.push({ field: "quantityMilli", message: "Quantity must be greater than zero" });
  } else {
    quantityMilli = rawQuantity;
  }

  const note = validateOptionalText(data.note, "note", issues, 200);
  if (note !== undefined && note === "" && (type === "waste" || type === "adjustment")) {
    issues.push({ field: "note", message: "A reason is required for waste and adjustments" });
  }

  return finish(
    {
      type: type as ManualInventoryMovementType,
      quantityMilli: quantityMilli as number,
      note: note as string,
    },
    issues,
  );
}

export function parseInventoryMovementListQuery(raw: unknown): InventoryMovementListQuery {
  if (!isRecord(raw)) return { limit: INVENTORY_MOVEMENT_LIMIT_DEFAULT };
  const issues: ValidationIssue[] = [];
  const query: InventoryMovementListQuery = { limit: INVENTORY_MOVEMENT_LIMIT_DEFAULT };

  if (raw.itemId !== undefined) {
    if (typeof raw.itemId !== "string") {
      issues.push({ field: "itemId", message: "Must be a single string" });
    } else {
      const trimmed = raw.itemId.trim();
      if (trimmed.length < 1 || trimmed.length > 64) {
        issues.push({ field: "itemId", message: "Must be between 1 and 64 characters" });
      } else {
        query.itemId = trimmed;
      }
    }
  }
  if (raw.type !== undefined) {
    if (
      typeof raw.type !== "string" ||
      !(INVENTORY_MOVEMENT_TYPES as readonly string[]).includes(raw.type)
    ) {
      issues.push({
        field: "type",
        message: `Must be one of: ${INVENTORY_MOVEMENT_TYPES.join(", ")}`,
      });
    } else {
      query.type = raw.type as InventoryMovementType;
    }
  }
  if (raw.limit !== undefined) {
    if (typeof raw.limit !== "string" || !/^\d+$/.test(raw.limit)) {
      issues.push({ field: "limit", message: "Must be a positive integer" });
    } else {
      const parsed = Number(raw.limit);
      if (parsed < 1 || parsed > INVENTORY_MOVEMENT_LIMIT_MAX) {
        issues.push({
          field: "limit",
          message: `Must be between 1 and ${INVENTORY_MOVEMENT_LIMIT_MAX}`,
        });
      } else {
        query.limit = parsed;
      }
    }
  }
  return finish(query, issues);
}

export function parseRecipeInput(input: unknown): RecipeInput {
  const data = requireRecord(input, "recipe");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, new Set(["items"]), issues);

  const items: RecipeItemInput[] = [];
  if (!Array.isArray(data.items)) {
    issues.push({ field: "items", message: "Must be an array" });
  } else {
    if (data.items.length > INVENTORY_MAX_RECIPE_ITEMS) {
      issues.push({
        field: "items",
        message: `At most ${INVENTORY_MAX_RECIPE_ITEMS} ingredients are allowed`,
      });
    }
    const seen = new Set<string>();
    data.items.forEach((entry, index) => {
      const prefix = `items[${index}]`;
      if (!isRecord(entry)) {
        issues.push({ field: prefix, message: "Each ingredient must be an object" });
        return;
      }
      rejectUnknownKeys(entry, new Set(["itemId", "quantityMilli"]), issues, prefix);
      const itemId = validateRequiredText(entry.itemId, `${prefix}.itemId`, issues, 1, 64);
      const quantityMilli = validateInteger(
        entry.quantityMilli,
        `${prefix}.quantityMilli`,
        issues,
        1,
        INVENTORY_MAX_QUANTITY_MILLI,
      );
      if (itemId !== undefined) {
        if (seen.has(itemId)) {
          issues.push({ field: `${prefix}.itemId`, message: "Duplicate ingredient" });
          return;
        }
        seen.add(itemId);
        if (quantityMilli !== undefined) items.push({ itemId, quantityMilli });
      }
    });
  }
  return finish({ items }, issues);
}

export function deriveStockStatus(
  stockMilli: number,
  reorderLevelMilli: number,
): InventoryStockStatus {
  if (stockMilli <= 0) return "out";
  if (reorderLevelMilli > 0 && stockMilli <= reorderLevelMilli) return "low";
  return "ok";
}
