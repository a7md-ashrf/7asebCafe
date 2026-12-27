import { randomUUID } from "node:crypto";
import { parseCreateCategory, parseUpdateCategory, type Category } from "../../../shared/catalog";
import type { SqliteDatabase } from "../../db/connection";
import { recordAuditEvent } from "../audit-log";
import { ServiceError } from "../service-error";
import type { CatalogMutationContext } from "./context";

interface CategoryRow {
  id: string;
  name: string;
  sort_order: number;
  active: number;
  created_at: string;
  updated_at: string;
}

function mapCategory(row: CategoryRow): Category {
  return {
    id: row.id,
    name: row.name,
    sortOrder: row.sort_order,
    active: row.active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function isUniqueConstraint(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: string }).code === "SQLITE_CONSTRAINT_UNIQUE"
  );
}

export function listCategories(database: SqliteDatabase): Category[] {
  const rows = database
    .prepare("SELECT * FROM categories ORDER BY sort_order ASC, name COLLATE NOCASE ASC")
    .all() as CategoryRow[];
  return rows.map(mapCategory);
}

export function getCategoryById(database: SqliteDatabase, id: string): Category | undefined {
  const row = database.prepare("SELECT * FROM categories WHERE id = ?").get(id) as
    | CategoryRow
    | undefined;
  return row ? mapCategory(row) : undefined;
}

export function findCategoryByName(database: SqliteDatabase, name: string): Category | undefined {
  const row = database
    .prepare("SELECT * FROM categories WHERE name = ? COLLATE NOCASE")
    .get(name.trim()) as CategoryRow | undefined;
  return row ? mapCategory(row) : undefined;
}

export function createCategory(
  database: SqliteDatabase,
  input: unknown,
  context: CatalogMutationContext,
): Category {
  const parsed = parseCreateCategory(input);
  const timestamp = (context.now ?? new Date()).toISOString();
  const id = randomUUID();
  const row: CategoryRow = {
    id,
    name: parsed.name,
    sort_order: parsed.sortOrder,
    active: parsed.active ? 1 : 0,
    created_at: timestamp,
    updated_at: timestamp,
  };

  try {
    database.transaction(() => {
      database
        .prepare(
          `INSERT INTO categories (id, name, sort_order, active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(row.id, row.name, row.sort_order, row.active, row.created_at, row.updated_at);
      recordAuditEvent(database, {
        actor: context.actor,
        action: "category.created",
        entityType: "category",
        entityId: id,
        metadata: { name: parsed.name },
        operationId: context.operationId,
        createdAt: timestamp,
      });
    })();
  } catch (error) {
    if (isUniqueConstraint(error)) {
      throw new ServiceError(409, "category_name_taken", "Category name is already in use");
    }
    throw error;
  }

  return mapCategory(row);
}

export function updateCategory(
  database: SqliteDatabase,
  categoryId: string,
  input: unknown,
  context: CatalogMutationContext,
): Category {
  const patch = parseUpdateCategory(input);
  const existing = getCategoryById(database, categoryId);
  if (!existing) throw new ServiceError(404, "category_not_found", "Category not found");

  const timestamp = (context.now ?? new Date()).toISOString();
  const next: Category = {
    ...existing,
    ...patch,
    updatedAt: timestamp,
  };

  try {
    database.transaction(() => {
      database
        .prepare(
          `UPDATE categories
           SET name = ?, sort_order = ?, active = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(next.name, next.sortOrder, next.active ? 1 : 0, next.updatedAt, categoryId);
      recordAuditEvent(database, {
        actor: context.actor,
        action: "category.updated",
        entityType: "category",
        entityId: categoryId,
        metadata: { changed: Object.keys(patch), name: next.name },
        operationId: context.operationId,
        createdAt: timestamp,
      });
    })();
  } catch (error) {
    if (isUniqueConstraint(error)) {
      throw new ServiceError(409, "category_name_taken", "Category name is already in use");
    }
    throw error;
  }

  return next;
}

export function deleteCategory(
  database: SqliteDatabase,
  categoryId: string,
  context: CatalogMutationContext,
): void {
  const existing = getCategoryById(database, categoryId);
  if (!existing) throw new ServiceError(404, "category_not_found", "Category not found");

  const timestamp = (context.now ?? new Date()).toISOString();
  database.transaction(() => {
    database.prepare("DELETE FROM categories WHERE id = ?").run(categoryId);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "category.deleted",
      entityType: "category",
      entityId: categoryId,
      metadata: { name: existing.name },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();
}
