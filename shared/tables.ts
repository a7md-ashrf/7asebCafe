import { ValidationError, type ValidationIssue } from "./errors";

export const TABLE_STATUSES = ["available", "occupied", "inactive"] as const;
export type TableStatus = (typeof TABLE_STATUSES)[number];

export interface Floor {
  id: string;
  name: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface TableActiveOrder {
  id: string;
  orderNumber: number;
  status: "open" | "held";
}

export interface DiningTable {
  id: string;
  floorId: string;
  floorName: string;
  name: string;
  seats: number;
  sortOrder: number;
  active: boolean;
  status: TableStatus;
  activeOrder: TableActiveOrder | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateFloorInput {
  name: string;
  sortOrder: number;
}

export interface UpdateFloorPatch {
  name?: string;
  sortOrder?: number;
}

export interface CreateTableInput {
  floorId: string;
  name: string;
  seats: number;
  sortOrder: number;
  active: boolean;
}

export interface UpdateTablePatch {
  floorId?: string;
  name?: string;
  seats?: number;
  sortOrder?: number;
  active?: boolean;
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
  if (trimmed.length < 1 || trimmed.length > 60) {
    issues.push({ field, message: "Must be between 1 and 60 characters" });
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

const FLOOR_KEYS = new Set(["name", "sortOrder"]);
const TABLE_KEYS = new Set(["floorId", "name", "seats", "sortOrder", "active"]);

export function parseCreateFloor(input: unknown): CreateFloorInput {
  const data = requireRecord(input, "floor");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, FLOOR_KEYS, issues);

  const name = validateName(data.name, "name", issues);
  const sortOrder =
    data.sortOrder === undefined
      ? 0
      : validateInteger(data.sortOrder, "sortOrder", issues, 0, 1_000_000);

  return finish({ name: name as string, sortOrder: sortOrder as number }, issues);
}

export function parseUpdateFloor(input: unknown): UpdateFloorPatch {
  const data = requireRecord(input, "floor");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, FLOOR_KEYS, issues);
  if (Object.keys(data).length === 0) {
    issues.push({ field: "floor", message: "At least one field is required" });
  }

  const patch: UpdateFloorPatch = {};
  if ("name" in data) {
    const name = validateName(data.name, "name", issues);
    if (name !== undefined) patch.name = name;
  }
  if ("sortOrder" in data) {
    const sortOrder = validateInteger(data.sortOrder, "sortOrder", issues, 0, 1_000_000);
    if (sortOrder !== undefined) patch.sortOrder = sortOrder;
  }
  return finish(patch, issues);
}

export function parseCreateTable(input: unknown): CreateTableInput {
  const data = requireRecord(input, "table");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, TABLE_KEYS, issues);

  const floorId = validateId(data.floorId, "floorId", issues);
  const name = validateName(data.name, "name", issues);
  const seats = data.seats === undefined ? 4 : validateInteger(data.seats, "seats", issues, 0, 99);
  const sortOrder =
    data.sortOrder === undefined
      ? 0
      : validateInteger(data.sortOrder, "sortOrder", issues, 0, 1_000_000);
  const active = data.active === undefined ? true : validateBoolean(data.active, "active", issues);

  return finish(
    {
      floorId: floorId as string,
      name: name as string,
      seats: seats as number,
      sortOrder: sortOrder as number,
      active: active as boolean,
    },
    issues,
  );
}

export function parseUpdateTable(input: unknown): UpdateTablePatch {
  const data = requireRecord(input, "table");
  const issues: ValidationIssue[] = [];
  rejectUnknownKeys(data, TABLE_KEYS, issues);
  if (Object.keys(data).length === 0) {
    issues.push({ field: "table", message: "At least one field is required" });
  }

  const patch: UpdateTablePatch = {};
  if ("floorId" in data) {
    const floorId = validateId(data.floorId, "floorId", issues);
    if (floorId !== undefined) patch.floorId = floorId;
  }
  if ("name" in data) {
    const name = validateName(data.name, "name", issues);
    if (name !== undefined) patch.name = name;
  }
  if ("seats" in data) {
    const seats = validateInteger(data.seats, "seats", issues, 0, 99);
    if (seats !== undefined) patch.seats = seats;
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
