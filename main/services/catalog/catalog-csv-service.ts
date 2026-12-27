import { randomUUID } from "node:crypto";
import {
  parseCreateAddon,
  parseCreateAddonGroup,
  parseCreateCategory,
  parseCreateProduct,
  parseCreateVariant,
} from "../../../shared/catalog";
import { CsvParseError, parseCsv, toCsv } from "../../../shared/csv";
import { ValidationError, type ValidationIssue } from "../../../shared/errors";
import type { SqliteDatabase } from "../../db/connection";
import { recordAuditEvent } from "../audit-log";
import { findAddonGroupByName, listAddonGroups } from "./addon-groups-service";
import { findCategoryByName, listCategories } from "./categories-service";
import type { CatalogMutationContext } from "./context";
import { listProducts } from "./products-service";

const CATEGORY_COLUMNS = ["name", "sortOrder", "active"] as const;
const ADDON_GROUP_COLUMNS = [
  "name",
  "description",
  "required",
  "minSelections",
  "maxSelections",
  "sortOrder",
  "active",
  "addons",
] as const;
const PRODUCT_COLUMNS = [
  "name",
  "description",
  "sku",
  "category",
  "priceMinor",
  "sortOrder",
  "active",
  "variants",
  "addonGroups",
] as const;

interface ParsedCsvRow {
  rowNumber: number;
  cells: string[];
}

export interface CsvImportSummary {
  created: number;
  updated: number;
}

function parseCsvTable(csv: string, columns: readonly string[]): ParsedCsvRow[] {
  let parsedRows: string[][];
  try {
    parsedRows = parseCsv(csv);
  } catch (error) {
    if (error instanceof CsvParseError) {
      throw new ValidationError([{ field: "csv", message: error.message }]);
    }
    throw error;
  }

  const nonEmpty = parsedRows.filter((row) => row.some((cell) => cell.trim() !== ""));
  if (nonEmpty.length === 0) {
    throw new ValidationError([{ field: "csv", message: "CSV is empty" }]);
  }

  const header = nonEmpty[0].map((cell) => cell.trim());
  if (
    header.length !== columns.length ||
    header.some((column, index) => column !== columns[index])
  ) {
    throw new ValidationError([
      { field: "csv", message: `Expected columns: ${columns.join(", ")}` },
    ]);
  }

  const issues: ValidationIssue[] = [];
  const rows: ParsedCsvRow[] = [];
  nonEmpty.slice(1).forEach((row, index) => {
    const rowNumber = index + 2;
    if (row.length !== columns.length) {
      issues.push({
        field: `row ${rowNumber}`,
        message: `Expected ${columns.length} columns`,
      });
      return;
    }
    rows.push({ rowNumber, cells: row.map((cell) => cell.trim()) });
  });
  if (issues.length > 0) throw new ValidationError(issues);
  return rows;
}

function appendIssues(target: ValidationIssue[], error: unknown, prefix: string): void {
  if (!(error instanceof ValidationError)) throw error;
  for (const issue of error.issues) {
    target.push({ field: `${prefix} ${issue.field}`, message: issue.message });
  }
}

function parseBooleanCell(
  value: string,
  field: string,
  rowNumber: number,
  issues: ValidationIssue[],
): boolean | undefined {
  if (value === "") return undefined;
  const normalized = value.toLowerCase();
  if (normalized === "true" || normalized === "1" || normalized === "yes") return true;
  if (normalized === "false" || normalized === "0" || normalized === "no") return false;
  issues.push({ field: `row ${rowNumber} ${field}`, message: "Must be true or false" });
  return undefined;
}

function parseIntegerCell(
  value: string,
  field: string,
  rowNumber: number,
  issues: ValidationIssue[],
): number | undefined {
  if (value === "") return undefined;
  if (!/^-?\d+$/.test(value)) {
    issues.push({ field: `row ${rowNumber} ${field}`, message: "Must be an integer" });
    return undefined;
  }
  return Number(value);
}

function parseJsonCell(
  value: string,
  field: string,
  rowNumber: number,
  issues: ValidationIssue[],
): unknown {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    issues.push({ field: `row ${rowNumber} ${field}`, message: "Must be valid JSON" });
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function exportHeader(columns: readonly string[]): (string | number | boolean)[] {
  return [...columns];
}

export function exportCategoriesCsv(database: SqliteDatabase): string {
  const rows = [exportHeader(CATEGORY_COLUMNS)];
  for (const category of listCategories(database)) {
    rows.push([category.name, category.sortOrder, category.active]);
  }
  return toCsv(rows);
}

export function importCategoriesCsv(
  database: SqliteDatabase,
  csv: string,
  context: CatalogMutationContext,
): CsvImportSummary {
  const rows = parseCsvTable(csv, CATEGORY_COLUMNS);
  const issues: ValidationIssue[] = [];
  const parsedRows: Array<{ rowNumber: number; name: string; sortOrder: number; active: boolean }> =
    [];
  const seenNames = new Map<string, number>();

  for (const row of rows) {
    const [nameCell, sortOrderCell, activeCell] = row.cells;
    const candidate: Record<string, unknown> = { name: nameCell };
    const sortOrder = parseIntegerCell(sortOrderCell, "sortOrder", row.rowNumber, issues);
    if (sortOrder !== undefined) candidate.sortOrder = sortOrder;
    const active = parseBooleanCell(activeCell, "active", row.rowNumber, issues);
    if (active !== undefined) candidate.active = active;

    try {
      const parsed = parseCreateCategory(candidate);
      const key = parsed.name.toLowerCase();
      const firstRow = seenNames.get(key);
      if (firstRow !== undefined) {
        issues.push({
          field: `row ${row.rowNumber} name`,
          message: `Duplicate name (also on row ${firstRow})`,
        });
      } else {
        seenNames.set(key, row.rowNumber);
        parsedRows.push({ rowNumber: row.rowNumber, ...parsed });
      }
    } catch (error) {
      appendIssues(issues, error, `row ${row.rowNumber}`);
    }
  }
  if (issues.length > 0) throw new ValidationError(issues);

  const timestamp = (context.now ?? new Date()).toISOString();
  let created = 0;
  let updated = 0;

  database.transaction(() => {
    for (const row of parsedRows) {
      const existing = findCategoryByName(database, row.name);
      if (existing) {
        database
          .prepare(
            "UPDATE categories SET name = ?, sort_order = ?, active = ?, updated_at = ? WHERE id = ?",
          )
          .run(row.name, row.sortOrder, row.active ? 1 : 0, timestamp, existing.id);
        updated += 1;
      } else {
        database
          .prepare(
            `INSERT INTO categories (id, name, sort_order, active, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .run(randomUUID(), row.name, row.sortOrder, row.active ? 1 : 0, timestamp, timestamp);
        created += 1;
      }
    }
    recordAuditEvent(database, {
      actor: context.actor,
      action: "catalog.categories_imported",
      entityType: "catalog",
      entityId: "categories",
      metadata: { created, updated },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return { created, updated };
}

export function exportAddonGroupsCsv(database: SqliteDatabase): string {
  const rows = [exportHeader(ADDON_GROUP_COLUMNS)];
  for (const group of listAddonGroups(database)) {
    const addons = group.addons.map((addon) => ({
      name: addon.name,
      priceMinor: addon.priceMinor,
      sortOrder: addon.sortOrder,
      active: addon.active,
    }));
    rows.push([
      group.name,
      group.description,
      group.required,
      group.minSelections,
      group.maxSelections === null ? "" : group.maxSelections,
      group.sortOrder,
      group.active,
      JSON.stringify(addons),
    ]);
  }
  return toCsv(rows);
}

interface ParsedAddonGroupCsvRow {
  name: string;
  description: string;
  required: boolean;
  minSelections: number;
  maxSelections: number | null;
  sortOrder: number;
  active: boolean;
  addons: Array<{ name: string; priceMinor: number; sortOrder: number; active: boolean }>;
}

function parseAddonListCell(
  cell: string,
  rowNumber: number,
  issues: ValidationIssue[],
): ParsedAddonGroupCsvRow["addons"] {
  if (cell === "") return [];
  const raw = parseJsonCell(cell, "addons", rowNumber, issues);
  if (!Array.isArray(raw)) {
    issues.push({ field: `row ${rowNumber} addons`, message: "Must be a JSON array" });
    return [];
  }

  const addons: ParsedAddonGroupCsvRow["addons"] = [];
  raw.forEach((entry, index) => {
    if (!isRecord(entry)) {
      issues.push({
        field: `row ${rowNumber} addons[${index}]`,
        message: "Each add-on must be an object",
      });
      return;
    }
    try {
      const parsed = parseCreateAddon(entry);
      addons.push(parsed);
    } catch (error) {
      appendIssues(issues, error, `row ${rowNumber} addons[${index}]`);
    }
  });
  return addons;
}

export function importAddonGroupsCsv(
  database: SqliteDatabase,
  csv: string,
  context: CatalogMutationContext,
): CsvImportSummary {
  const rows = parseCsvTable(csv, ADDON_GROUP_COLUMNS);
  const issues: ValidationIssue[] = [];
  const parsedRows: ParsedAddonGroupCsvRow[] = [];
  const seenNames = new Map<string, number>();

  for (const row of rows) {
    const [
      nameCell,
      descriptionCell,
      requiredCell,
      minCell,
      maxCell,
      sortOrderCell,
      activeCell,
      addonsCell,
    ] = row.cells;
    const candidate: Record<string, unknown> = { name: nameCell, description: descriptionCell };
    const required = parseBooleanCell(requiredCell, "required", row.rowNumber, issues);
    if (required !== undefined) candidate.required = required;
    const minSelections = parseIntegerCell(minCell, "minSelections", row.rowNumber, issues);
    if (minSelections !== undefined) candidate.minSelections = minSelections;
    if (maxCell === "") {
      candidate.maxSelections = null;
    } else {
      const maxSelections = parseIntegerCell(maxCell, "maxSelections", row.rowNumber, issues);
      if (maxSelections !== undefined) candidate.maxSelections = maxSelections;
    }
    const sortOrder = parseIntegerCell(sortOrderCell, "sortOrder", row.rowNumber, issues);
    if (sortOrder !== undefined) candidate.sortOrder = sortOrder;
    const active = parseBooleanCell(activeCell, "active", row.rowNumber, issues);
    if (active !== undefined) candidate.active = active;

    const addons = parseAddonListCell(addonsCell, row.rowNumber, issues);
    let parsedGroup: Omit<ParsedAddonGroupCsvRow, "addons"> | null = null;
    try {
      parsedGroup = parseCreateAddonGroup(candidate);
    } catch (error) {
      appendIssues(issues, error, `row ${row.rowNumber}`);
    }
    if (!parsedGroup) continue;

    const key = parsedGroup.name.toLowerCase();
    const firstRow = seenNames.get(key);
    if (firstRow !== undefined) {
      issues.push({
        field: `row ${row.rowNumber} name`,
        message: `Duplicate name (also on row ${firstRow})`,
      });
      continue;
    }
    seenNames.set(key, row.rowNumber);
    parsedRows.push({ ...parsedGroup, addons });
  }
  if (issues.length > 0) throw new ValidationError(issues);

  const timestamp = (context.now ?? new Date()).toISOString();
  let created = 0;
  let updated = 0;

  database.transaction(() => {
    for (const group of parsedRows) {
      const existing = findAddonGroupByName(database, group.name);
      const groupId = existing?.id ?? randomUUID();
      if (existing) {
        database
          .prepare(
            `UPDATE addon_groups SET
              name = ?, description = ?, required = ?, min_selections = ?, max_selections = ?,
              sort_order = ?, active = ?, updated_at = ?
             WHERE id = ?`,
          )
          .run(
            group.name,
            group.description,
            group.required ? 1 : 0,
            group.minSelections,
            group.maxSelections,
            group.sortOrder,
            group.active ? 1 : 0,
            timestamp,
            groupId,
          );
        updated += 1;
      } else {
        database
          .prepare(
            `INSERT INTO addon_groups (
              id, name, description, required, min_selections, max_selections,
              sort_order, active, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            groupId,
            group.name,
            group.description,
            group.required ? 1 : 0,
            group.minSelections,
            group.maxSelections,
            group.sortOrder,
            group.active ? 1 : 0,
            timestamp,
            timestamp,
          );
        created += 1;
      }

      const existingAddons = database
        .prepare("SELECT id, name FROM addons WHERE group_id = ?")
        .all(groupId) as Array<{ id: string; name: string }>;
      const remaining = new Map(existingAddons.map((item) => [item.name.toLowerCase(), item.id]));

      for (const addon of group.addons) {
        const existingId = remaining.get(addon.name.toLowerCase());
        if (existingId) {
          remaining.delete(addon.name.toLowerCase());
          database
            .prepare(
              `UPDATE addons SET name = ?, price_minor = ?, sort_order = ?, active = ?, updated_at = ?
               WHERE id = ?`,
            )
            .run(
              addon.name,
              addon.priceMinor,
              addon.sortOrder,
              addon.active ? 1 : 0,
              timestamp,
              existingId,
            );
        } else {
          database
            .prepare(
              `INSERT INTO addons (
                id, group_id, name, price_minor, sort_order, active, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .run(
              randomUUID(),
              groupId,
              addon.name,
              addon.priceMinor,
              addon.sortOrder,
              addon.active ? 1 : 0,
              timestamp,
              timestamp,
            );
        }
      }

      for (const staleId of remaining.values()) {
        database.prepare("DELETE FROM addons WHERE id = ?").run(staleId);
      }
    }

    recordAuditEvent(database, {
      actor: context.actor,
      action: "catalog.addon_groups_imported",
      entityType: "catalog",
      entityId: "addon_groups",
      metadata: { created, updated },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return { created, updated };
}

export function exportProductsCsv(database: SqliteDatabase): string {
  const categoryNames = new Map(
    listCategories(database).map((category) => [category.id, category.name]),
  );
  const groupNames = new Map(listAddonGroups(database).map((group) => [group.id, group.name]));
  const rows = [exportHeader(PRODUCT_COLUMNS)];

  for (const product of listProducts(database, {})) {
    const variants = product.variants.map((variant) => ({
      name: variant.name,
      priceMinor: variant.priceMinor,
      sortOrder: variant.sortOrder,
      active: variant.active,
    }));
    const addonGroups = product.addonGroupIds
      .map((groupId) => groupNames.get(groupId))
      .filter((name): name is string => Boolean(name));

    rows.push([
      product.name,
      product.description,
      product.sku ?? "",
      product.categoryId ? (categoryNames.get(product.categoryId) ?? "") : "",
      product.priceMinor,
      product.sortOrder,
      product.active,
      JSON.stringify(variants),
      JSON.stringify(addonGroups),
    ]);
  }
  return toCsv(rows);
}

interface ParsedProductCsvRow {
  product: ReturnType<typeof parseCreateProduct>;
  variants: ReturnType<typeof parseCreateVariant>[];
  addonGroupIds: string[];
}

function parseVariantsCell(
  cell: string,
  rowNumber: number,
  issues: ValidationIssue[],
): ParsedProductCsvRow["variants"] {
  if (cell === "") return [];
  const raw = parseJsonCell(cell, "variants", rowNumber, issues);
  if (!Array.isArray(raw)) {
    issues.push({ field: `row ${rowNumber} variants`, message: "Must be a JSON array" });
    return [];
  }

  const variants: ParsedProductCsvRow["variants"] = [];
  raw.forEach((entry, index) => {
    if (!isRecord(entry)) {
      issues.push({
        field: `row ${rowNumber} variants[${index}]`,
        message: "Each variant must be an object",
      });
      return;
    }
    try {
      variants.push(parseCreateVariant(entry));
    } catch (error) {
      appendIssues(issues, error, `row ${rowNumber} variants[${index}]`);
    }
  });
  return variants;
}

function parseAddonGroupNamesCell(
  database: SqliteDatabase,
  cell: string,
  rowNumber: number,
  issues: ValidationIssue[],
): string[] {
  if (cell === "") return [];
  const raw = parseJsonCell(cell, "addonGroups", rowNumber, issues);
  if (!Array.isArray(raw)) {
    issues.push({ field: `row ${rowNumber} addonGroups`, message: "Must be a JSON array" });
    return [];
  }

  const groupIds: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== "string" || entry.trim() === "") {
      issues.push({
        field: `row ${rowNumber} addonGroups`,
        message: "Each add-on group must be a non-empty name",
      });
      continue;
    }
    const group = findAddonGroupByName(database, entry);
    if (!group) {
      issues.push({
        field: `row ${rowNumber} addonGroups`,
        message: `Unknown add-on group: ${entry}`,
      });
      continue;
    }
    if (!groupIds.includes(group.id)) groupIds.push(group.id);
  }
  return groupIds;
}

export function importProductsCsv(
  database: SqliteDatabase,
  csv: string,
  context: CatalogMutationContext,
): CsvImportSummary {
  const rows = parseCsvTable(csv, PRODUCT_COLUMNS);
  const issues: ValidationIssue[] = [];
  const parsedRows: ParsedProductCsvRow[] = [];

  for (const row of rows) {
    const [
      nameCell,
      descriptionCell,
      skuCell,
      categoryCell,
      priceCell,
      sortOrderCell,
      activeCell,
      variantsCell,
      addonGroupsCell,
    ] = row.cells;

    let category: ReturnType<typeof findCategoryByName> = undefined;
    if (categoryCell !== "") {
      category = findCategoryByName(database, categoryCell);
      if (!category) {
        issues.push({
          field: `row ${row.rowNumber} category`,
          message: `Unknown category: ${categoryCell}`,
        });
      }
    }

    const candidate: Record<string, unknown> = {
      name: nameCell,
      description: descriptionCell,
      sku: skuCell === "" ? null : skuCell,
      categoryId: category?.id ?? null,
    };
    const priceMinor = parseIntegerCell(priceCell, "priceMinor", row.rowNumber, issues);
    if (priceMinor !== undefined) candidate.priceMinor = priceMinor;
    const sortOrder = parseIntegerCell(sortOrderCell, "sortOrder", row.rowNumber, issues);
    if (sortOrder !== undefined) candidate.sortOrder = sortOrder;
    const active = parseBooleanCell(activeCell, "active", row.rowNumber, issues);
    if (active !== undefined) candidate.active = active;

    const variants = parseVariantsCell(variantsCell, row.rowNumber, issues);
    const addonGroupIds = parseAddonGroupNamesCell(
      database,
      addonGroupsCell,
      row.rowNumber,
      issues,
    );

    try {
      const product = parseCreateProduct(candidate);
      parsedRows.push({ product, variants, addonGroupIds });
    } catch (error) {
      appendIssues(issues, error, `row ${row.rowNumber}`);
    }
  }
  if (issues.length > 0) throw new ValidationError(issues);

  const timestamp = (context.now ?? new Date()).toISOString();

  database.transaction(() => {
    for (const row of parsedRows) {
      const productId = randomUUID();
      database
        .prepare(
          `INSERT INTO products (
            id, name, description, sku, category_id, price_minor, sort_order, active,
            image_path, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
        )
        .run(
          productId,
          row.product.name,
          row.product.description,
          row.product.sku,
          row.product.categoryId,
          row.product.priceMinor,
          row.product.sortOrder,
          row.product.active ? 1 : 0,
          timestamp,
          timestamp,
        );

      for (const variant of row.variants) {
        database
          .prepare(
            `INSERT INTO product_variants (
              id, product_id, name, price_minor, sort_order, active, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            randomUUID(),
            productId,
            variant.name,
            variant.priceMinor,
            variant.sortOrder,
            variant.active ? 1 : 0,
            timestamp,
            timestamp,
          );
      }

      row.addonGroupIds.forEach((groupId, index) => {
        database
          .prepare(
            "INSERT INTO product_addon_groups (product_id, group_id, sort_order) VALUES (?, ?, ?)",
          )
          .run(productId, groupId, index);
      });
    }

    recordAuditEvent(database, {
      actor: context.actor,
      action: "catalog.products_imported",
      entityType: "catalog",
      entityId: "products",
      metadata: { created: parsedRows.length, updated: 0 },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return { created: parsedRows.length, updated: 0 };
}
