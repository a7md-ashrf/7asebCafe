import { ValidationError, type ValidationIssue } from "./errors";

export interface Category {
  id: string;
  name: string;
  sortOrder: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductVariant {
  id: string;
  productId: string;
  name: string;
  priceMinor: number;
  sortOrder: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Addon {
  id: string;
  groupId: string;
  name: string;
  priceMinor: number;
  sortOrder: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AddonGroup {
  id: string;
  name: string;
  description: string;
  required: boolean;
  minSelections: number;
  maxSelections: number | null;
  sortOrder: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  addons: Addon[];
}

export interface Product {
  id: string;
  name: string;
  description: string;
  sku: string | null;
  categoryId: string | null;
  priceMinor: number;
  sortOrder: number;
  active: boolean;
  imageUrl: string | null;
  createdAt: string;
  updatedAt: string;
  variants: ProductVariant[];
  addonGroupIds: string[];
}

export interface CategoryInput {
  name: string;
  sortOrder: number;
  active: boolean;
}

export type CategoryPatch = Partial<CategoryInput>;

export interface ProductInput {
  name: string;
  description: string;
  sku: string | null;
  categoryId: string | null;
  priceMinor: number;
  sortOrder: number;
  active: boolean;
}

export type ProductPatch = Partial<ProductInput>;

export interface ProductVariantInput {
  name: string;
  priceMinor: number;
  sortOrder: number;
  active: boolean;
}

export type ProductVariantPatch = Partial<ProductVariantInput>;

export interface AddonGroupInput {
  name: string;
  description: string;
  required: boolean;
  minSelections: number;
  maxSelections: number | null;
  sortOrder: number;
  active: boolean;
}

export type AddonGroupPatch = Partial<AddonGroupInput>;

export interface AddonInput {
  name: string;
  priceMinor: number;
  sortOrder: number;
  active: boolean;
}

export type AddonPatch = Partial<AddonInput>;

export interface ProductListQuery {
  search?: string;
  categoryId?: string;
  active?: boolean;
}

export interface AddonGroupIdsInput {
  addonGroupIds: string[];
}

export interface ImageDataUrlInput {
  mimeType: "image/png" | "image/jpeg" | "image/webp";
  base64: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function rejectUnknownKeys(
  input: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  issues: ValidationIssue[],
): void {
  for (const key of Object.keys(input)) {
    if (!allowed.has(key)) issues.push({ field: key, message: "Unknown field" });
  }
}

function requireRecord(input: unknown, field: string): Record<string, unknown> {
  if (!isRecord(input)) {
    throw new ValidationError([{ field, message: "Payload must be a JSON object" }]);
  }
  return input;
}

function finish<T>(result: T, issues: ValidationIssue[]): T {
  if (issues.length > 0) throw new ValidationError(issues);
  return result;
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
  if (trimmed.length < 1 || trimmed.length > 100) {
    issues.push({ field, message: "Must be between 1 and 100 characters" });
    return undefined;
  }
  return trimmed;
}

function validateDescription(
  value: unknown,
  field: string,
  issues: ValidationIssue[],
): string | undefined {
  if (typeof value !== "string") {
    issues.push({ field, message: "Must be a string" });
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.length > 1000) {
    issues.push({ field, message: "Must be at most 1000 characters" });
    return undefined;
  }
  return trimmed;
}

function validateSku(value: unknown, issues: ValidationIssue[]): string | null | undefined {
  if (value === null) return null;
  if (typeof value !== "string") {
    issues.push({ field: "sku", message: "Must be a string or null" });
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.length > 64) {
    issues.push({ field: "sku", message: "Must be at most 64 characters" });
    return undefined;
  }
  return trimmed === "" ? null : trimmed;
}

function validateOptionalId(
  value: unknown,
  field: string,
  issues: ValidationIssue[],
): string | null | undefined {
  if (value === null) return null;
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

function validateNullableMaxSelections(
  value: unknown,
  issues: ValidationIssue[],
): number | null | undefined {
  if (value === null) return null;
  return validateInteger(value, "maxSelections", issues, 0, 1000);
}

function validateGroupBounds(issues: ValidationIssue[], min: number, max: number | null): void {
  if (max !== null && min > max) {
    issues.push({
      field: "maxSelections",
      message: "Must be greater than or equal to minSelections",
    });
  }
}

const CATEGORY_KEYS = new Set(["name", "sortOrder", "active"]);
const PRODUCT_KEYS = new Set([
  "name",
  "description",
  "sku",
  "categoryId",
  "priceMinor",
  "sortOrder",
  "active",
]);
const ADDON_GROUP_KEYS = new Set([
  "name",
  "description",
  "required",
  "minSelections",
  "maxSelections",
  "sortOrder",
  "active",
]);
const ADDON_KEYS = new Set(["name", "priceMinor", "sortOrder", "active"]);
const VARIANT_KEYS = new Set(["name", "priceMinor", "sortOrder", "active"]);

export function parseCreateCategory(input: unknown): CategoryInput {
  const data = requireRecord(input, "category");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, CATEGORY_KEYS, issues);

  const name = validateName(data.name, "name", issues);
  const sortOrder =
    data.sortOrder === undefined
      ? 0
      : validateInteger(data.sortOrder, "sortOrder", issues, 0, 1_000_000);
  const active = data.active === undefined ? true : validateBoolean(data.active, "active", issues);

  return finish(
    { name: name as string, sortOrder: sortOrder as number, active: active as boolean },
    issues,
  );
}

export function parseUpdateCategory(input: unknown): CategoryPatch {
  const data = requireRecord(input, "category");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, CATEGORY_KEYS, issues);
  if (Object.keys(data).length === 0) {
    issues.push({ field: "category", message: "At least one field is required" });
  }

  const patch: CategoryPatch = {};
  if ("name" in data) {
    const name = validateName(data.name, "name", issues);
    if (name !== undefined) patch.name = name;
  }
  if ("sortOrder" in data) {
    const sortOrder = validateInteger(data.sortOrder, "sortOrder", issues, 0, 1_000_000);
    if (sortOrder !== undefined) patch.sortOrder = sortOrder;
  }
  if ("active" in data) {
    const active = validateBoolean(data.active, "active", issues);
    if (active !== undefined) patch.active = active;
  }
  return finish(patch, issues);
}

export function parseCreateProduct(input: unknown): ProductInput {
  const data = requireRecord(input, "product");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, PRODUCT_KEYS, issues);

  const name = validateName(data.name, "name", issues);
  const description =
    data.description === undefined
      ? ""
      : validateDescription(data.description, "description", issues);
  const sku = data.sku === undefined ? null : validateSku(data.sku, issues);
  const categoryId =
    data.categoryId === undefined
      ? null
      : validateOptionalId(data.categoryId, "categoryId", issues);
  const priceMinor = validateInteger(data.priceMinor, "priceMinor", issues, 0, 1_000_000_000);
  const sortOrder =
    data.sortOrder === undefined
      ? 0
      : validateInteger(data.sortOrder, "sortOrder", issues, 0, 1_000_000);
  const active = data.active === undefined ? true : validateBoolean(data.active, "active", issues);

  return finish(
    {
      name: name as string,
      description: description as string,
      sku: sku ?? null,
      categoryId: categoryId ?? null,
      priceMinor: priceMinor as number,
      sortOrder: sortOrder as number,
      active: active as boolean,
    },
    issues,
  );
}

export function parseUpdateProduct(input: unknown): ProductPatch {
  const data = requireRecord(input, "product");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, PRODUCT_KEYS, issues);
  if (Object.keys(data).length === 0) {
    issues.push({ field: "product", message: "At least one field is required" });
  }

  const patch: ProductPatch = {};
  if ("name" in data) {
    const name = validateName(data.name, "name", issues);
    if (name !== undefined) patch.name = name;
  }
  if ("description" in data) {
    const description = validateDescription(data.description, "description", issues);
    if (description !== undefined) patch.description = description;
  }
  if ("sku" in data) {
    const sku = validateSku(data.sku, issues);
    if (sku !== undefined) patch.sku = sku;
  }
  if ("categoryId" in data) {
    const categoryId = validateOptionalId(data.categoryId, "categoryId", issues);
    if (categoryId !== undefined) patch.categoryId = categoryId;
  }
  if ("priceMinor" in data) {
    const priceMinor = validateInteger(data.priceMinor, "priceMinor", issues, 0, 1_000_000_000);
    if (priceMinor !== undefined) patch.priceMinor = priceMinor;
  }
  if ("sortOrder" in data) {
    const sortOrder = validateInteger(data.sortOrder, "sortOrder", issues, 0, 1_000_000);
    if (sortOrder !== undefined) patch.sortOrder = sortOrder;
  }
  if ("active" in data) {
    const active = validateBoolean(data.active, "active", issues);
    if (active !== undefined) patch.active = active;
  }
  return finish(patch, issues);
}

export function parseCreateAddonGroup(input: unknown): AddonGroupInput {
  const data = requireRecord(input, "addonGroup");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, ADDON_GROUP_KEYS, issues);

  const name = validateName(data.name, "name", issues);
  const description =
    data.description === undefined
      ? ""
      : validateDescription(data.description, "description", issues);
  const required =
    data.required === undefined ? false : validateBoolean(data.required, "required", issues);
  const minSelections =
    data.minSelections === undefined
      ? 0
      : validateInteger(data.minSelections, "minSelections", issues, 0, 1000);
  const maxSelections =
    data.maxSelections === undefined
      ? null
      : validateNullableMaxSelections(data.maxSelections, issues);
  const sortOrder =
    data.sortOrder === undefined
      ? 0
      : validateInteger(data.sortOrder, "sortOrder", issues, 0, 1_000_000);
  const active = data.active === undefined ? true : validateBoolean(data.active, "active", issues);

  if (minSelections !== undefined && maxSelections !== undefined) {
    validateGroupBounds(issues, minSelections, maxSelections);
  }

  return finish(
    {
      name: name as string,
      description: description as string,
      required: required as boolean,
      minSelections: minSelections as number,
      maxSelections: maxSelections as number | null,
      sortOrder: sortOrder as number,
      active: active as boolean,
    },
    issues,
  );
}

export function parseUpdateAddonGroup(input: unknown): AddonGroupPatch {
  const data = requireRecord(input, "addonGroup");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, ADDON_GROUP_KEYS, issues);
  if (Object.keys(data).length === 0) {
    issues.push({ field: "addonGroup", message: "At least one field is required" });
  }

  const patch: AddonGroupPatch = {};
  if ("name" in data) {
    const name = validateName(data.name, "name", issues);
    if (name !== undefined) patch.name = name;
  }
  if ("description" in data) {
    const description = validateDescription(data.description, "description", issues);
    if (description !== undefined) patch.description = description;
  }
  if ("required" in data) {
    const required = validateBoolean(data.required, "required", issues);
    if (required !== undefined) patch.required = required;
  }
  if ("minSelections" in data) {
    const minSelections = validateInteger(data.minSelections, "minSelections", issues, 0, 1000);
    if (minSelections !== undefined) patch.minSelections = minSelections;
  }
  if ("maxSelections" in data) {
    const maxSelections = validateNullableMaxSelections(data.maxSelections, issues);
    if (maxSelections !== undefined) patch.maxSelections = maxSelections;
  }
  if ("sortOrder" in data) {
    const sortOrder = validateInteger(data.sortOrder, "sortOrder", issues, 0, 1_000_000);
    if (sortOrder !== undefined) patch.sortOrder = sortOrder;
  }
  if ("active" in data) {
    const active = validateBoolean(data.active, "active", issues);
    if (active !== undefined) patch.active = active;
  }
  return finish(patch, issues);
}

export function parseCreateAddon(input: unknown): AddonInput {
  const data = requireRecord(input, "addon");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, ADDON_KEYS, issues);

  const name = validateName(data.name, "name", issues);
  const priceMinor =
    data.priceMinor === undefined
      ? 0
      : validateInteger(data.priceMinor, "priceMinor", issues, 0, 1_000_000_000);
  const sortOrder =
    data.sortOrder === undefined
      ? 0
      : validateInteger(data.sortOrder, "sortOrder", issues, 0, 1_000_000);
  const active = data.active === undefined ? true : validateBoolean(data.active, "active", issues);

  return finish(
    {
      name: name as string,
      priceMinor: priceMinor as number,
      sortOrder: sortOrder as number,
      active: active as boolean,
    },
    issues,
  );
}

export function parseUpdateAddon(input: unknown): AddonPatch {
  const data = requireRecord(input, "addon");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, ADDON_KEYS, issues);
  if (Object.keys(data).length === 0) {
    issues.push({ field: "addon", message: "At least one field is required" });
  }

  const patch: AddonPatch = {};
  if ("name" in data) {
    const name = validateName(data.name, "name", issues);
    if (name !== undefined) patch.name = name;
  }
  if ("priceMinor" in data) {
    const priceMinor = validateInteger(data.priceMinor, "priceMinor", issues, 0, 1_000_000_000);
    if (priceMinor !== undefined) patch.priceMinor = priceMinor;
  }
  if ("sortOrder" in data) {
    const sortOrder = validateInteger(data.sortOrder, "sortOrder", issues, 0, 1_000_000);
    if (sortOrder !== undefined) patch.sortOrder = sortOrder;
  }
  if ("active" in data) {
    const active = validateBoolean(data.active, "active", issues);
    if (active !== undefined) patch.active = active;
  }
  return finish(patch, issues);
}

export function parseCreateVariant(input: unknown): ProductVariantInput {
  const data = requireRecord(input, "variant");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, VARIANT_KEYS, issues);

  const name = validateName(data.name, "name", issues);
  const priceMinor = validateInteger(data.priceMinor, "priceMinor", issues, 0, 1_000_000_000);
  const sortOrder =
    data.sortOrder === undefined
      ? 0
      : validateInteger(data.sortOrder, "sortOrder", issues, 0, 1_000_000);
  const active = data.active === undefined ? true : validateBoolean(data.active, "active", issues);

  return finish(
    {
      name: name as string,
      priceMinor: priceMinor as number,
      sortOrder: sortOrder as number,
      active: active as boolean,
    },
    issues,
  );
}

export function parseUpdateVariant(input: unknown): ProductVariantPatch {
  const data = requireRecord(input, "variant");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, VARIANT_KEYS, issues);
  if (Object.keys(data).length === 0) {
    issues.push({ field: "variant", message: "At least one field is required" });
  }

  const patch: ProductVariantPatch = {};
  if ("name" in data) {
    const name = validateName(data.name, "name", issues);
    if (name !== undefined) patch.name = name;
  }
  if ("priceMinor" in data) {
    const priceMinor = validateInteger(data.priceMinor, "priceMinor", issues, 0, 1_000_000_000);
    if (priceMinor !== undefined) patch.priceMinor = priceMinor;
  }
  if ("sortOrder" in data) {
    const sortOrder = validateInteger(data.sortOrder, "sortOrder", issues, 0, 1_000_000);
    if (sortOrder !== undefined) patch.sortOrder = sortOrder;
  }
  if ("active" in data) {
    const active = validateBoolean(data.active, "active", issues);
    if (active !== undefined) patch.active = active;
  }
  return finish(patch, issues);
}

export function validateGroupSelections(
  minSelections: number,
  maxSelections: number | null,
  issues: ValidationIssue[] = [],
): ValidationIssue[] {
  validateGroupBounds(issues, minSelections, maxSelections);
  return issues;
}

const PRODUCT_QUERY_KEYS = new Set(["search", "categoryId", "active"]);

export function parseProductListQuery(raw: unknown): ProductListQuery {
  if (!isRecord(raw)) return {};
  const issues: ValidationIssue[] = [];
  const query: ProductListQuery = {};

  for (const key of Object.keys(raw)) {
    if (!PRODUCT_QUERY_KEYS.has(key)) continue;
    const value = raw[key];
    if (value === undefined) continue;

    if (key === "search") {
      if (typeof value !== "string") {
        issues.push({ field: "search", message: "Must be a single string" });
      } else if (value.trim()) {
        if (value.trim().length > 100) {
          issues.push({ field: "search", message: "Must be at most 100 characters" });
        } else {
          query.search = value.trim();
        }
      }
    } else if (key === "categoryId") {
      const categoryId = validateOptionalId(value, "categoryId", issues);
      if (categoryId) query.categoryId = categoryId;
    } else if (key === "active") {
      if (value === "true") query.active = true;
      else if (value === "false") query.active = false;
      else issues.push({ field: "active", message: "Must be true or false" });
    }
  }

  return finish(query, issues);
}

export function parseAddonGroupIdsInput(input: unknown): AddonGroupIdsInput {
  const data = requireRecord(input, "productAddonGroups");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, new Set(["addonGroupIds"]), issues);

  if (!Array.isArray(data.addonGroupIds)) {
    issues.push({ field: "addonGroupIds", message: "Must be an array of group IDs" });
    return finish({ addonGroupIds: [] }, issues);
  }
  if (data.addonGroupIds.length > 100) {
    issues.push({ field: "addonGroupIds", message: "At most 100 add-on groups are allowed" });
  }

  const ids: string[] = [];
  for (const item of data.addonGroupIds) {
    if (typeof item !== "string" || item.trim().length < 1 || item.trim().length > 64) {
      issues.push({ field: "addonGroupIds", message: "Each group ID must be a non-empty string" });
      continue;
    }
    const id = item.trim();
    if (!ids.includes(id)) ids.push(id);
  }

  return finish({ addonGroupIds: ids }, issues);
}

const MAX_IMAGE_BASE64_LENGTH = 7_000_000;

export function parseImageDataUrl(input: unknown): ImageDataUrlInput {
  const data = requireRecord(input, "image");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, new Set(["dataUrl"]), issues);

  if (typeof data.dataUrl !== "string") {
    issues.push({ field: "dataUrl", message: "Image data URL is required" });
    return finish({ mimeType: "image/png", base64: "" }, issues);
  }

  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(
    data.dataUrl.trim(),
  );
  if (!match) {
    issues.push({ field: "dataUrl", message: "Image must be a PNG, JPEG, or WebP data URL" });
    return finish({ mimeType: "image/png", base64: "" }, issues);
  }
  if (match[2].length > MAX_IMAGE_BASE64_LENGTH) {
    issues.push({ field: "dataUrl", message: "Image must be 5 MB or smaller" });
  }

  return finish(
    {
      mimeType: match[1] as ImageDataUrlInput["mimeType"],
      base64: match[2],
    },
    issues,
  );
}
