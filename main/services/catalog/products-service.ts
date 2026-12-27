import { randomUUID } from "node:crypto";
import {
  parseAddonGroupIdsInput,
  parseCreateProduct,
  parseCreateVariant,
  parseUpdateProduct,
  parseUpdateVariant,
  type Product,
  type ProductListQuery,
  type ProductVariant,
} from "../../../shared/catalog";
import { ValidationError } from "../../../shared/errors";
import type { SqliteDatabase } from "../../db/connection";
import { recordAuditEvent } from "../audit-log";
import { ServiceError } from "../service-error";
import type { CatalogMutationContext } from "./context";
import { deleteProductImageFile, productImageUrl, saveProductImage } from "./media-service";

interface ProductRow {
  id: string;
  name: string;
  description: string;
  sku: string | null;
  category_id: string | null;
  price_minor: number;
  sort_order: number;
  active: number;
  image_path: string | null;
  created_at: string;
  updated_at: string;
}

interface VariantRow {
  id: string;
  product_id: string;
  name: string;
  price_minor: number;
  sort_order: number;
  active: number;
  created_at: string;
  updated_at: string;
}

interface ProductAddonGroupRow {
  product_id: string;
  group_id: string;
}

function mapVariant(row: VariantRow): ProductVariant {
  return {
    id: row.id,
    productId: row.product_id,
    name: row.name,
    priceMinor: row.price_minor,
    sortOrder: row.sort_order,
    active: row.active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function getProductRow(database: SqliteDatabase, productId: string): ProductRow | undefined {
  return database.prepare("SELECT * FROM products WHERE id = ?").get(productId) as
    | ProductRow
    | undefined;
}

function placeholders(count: number): string {
  return Array.from({ length: count }, () => "?").join(", ");
}

function hydrateProducts(database: SqliteDatabase, rows: ProductRow[]): Product[] {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const inClause = placeholders(ids.length);

  const variantRows = database
    .prepare(
      `SELECT * FROM product_variants
       WHERE product_id IN (${inClause})
       ORDER BY sort_order ASC, name COLLATE NOCASE ASC`,
    )
    .all(...ids) as VariantRow[];
  const variantsByProduct = new Map<string, ProductVariant[]>();
  for (const row of variantRows) {
    const list = variantsByProduct.get(row.product_id) ?? [];
    list.push(mapVariant(row));
    variantsByProduct.set(row.product_id, list);
  }

  const groupRows = database
    .prepare(
      `SELECT product_id, group_id FROM product_addon_groups
       WHERE product_id IN (${inClause})
       ORDER BY sort_order ASC, group_id ASC`,
    )
    .all(...ids) as ProductAddonGroupRow[];
  const groupsByProduct = new Map<string, string[]>();
  for (const row of groupRows) {
    const list = groupsByProduct.get(row.product_id) ?? [];
    list.push(row.group_id);
    groupsByProduct.set(row.product_id, list);
  }

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    sku: row.sku,
    categoryId: row.category_id,
    priceMinor: row.price_minor,
    sortOrder: row.sort_order,
    active: row.active === 1,
    imageUrl: productImageUrl(row.image_path),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    variants: variantsByProduct.get(row.id) ?? [],
    addonGroupIds: groupsByProduct.get(row.id) ?? [],
  }));
}

export function listProducts(database: SqliteDatabase, query: ProductListQuery): Product[] {
  const conditions: string[] = [];
  const parameters: unknown[] = [];

  if (query.search) {
    conditions.push(
      `(instr(lower(name), lower(?)) > 0 OR instr(lower(description), lower(?)) > 0 OR instr(lower(COALESCE(sku, '')), lower(?)) > 0)`,
    );
    parameters.push(query.search, query.search, query.search);
  }
  if (query.categoryId) {
    conditions.push("category_id = ?");
    parameters.push(query.categoryId);
  }
  if (query.active !== undefined) {
    conditions.push("active = ?");
    parameters.push(query.active ? 1 : 0);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const rows = database
    .prepare(`SELECT * FROM products ${where} ORDER BY sort_order ASC, name COLLATE NOCASE ASC`)
    .all(...parameters) as ProductRow[];
  return hydrateProducts(database, rows);
}

export function getProductById(database: SqliteDatabase, productId: string): Product | undefined {
  const row = getProductRow(database, productId);
  return row ? hydrateProducts(database, [row])[0] : undefined;
}

function assertCategoryExists(database: SqliteDatabase, categoryId: string | null): void {
  if (categoryId === null) return;
  const row = database.prepare("SELECT id FROM categories WHERE id = ?").get(categoryId);
  if (!row) {
    throw new ValidationError([{ field: "categoryId", message: "Category not found" }]);
  }
}

export function createProduct(
  database: SqliteDatabase,
  input: unknown,
  context: CatalogMutationContext,
): Product {
  const parsed = parseCreateProduct(input);
  assertCategoryExists(database, parsed.categoryId);

  const timestamp = (context.now ?? new Date()).toISOString();
  const row: ProductRow = {
    id: randomUUID(),
    name: parsed.name,
    description: parsed.description,
    sku: parsed.sku,
    category_id: parsed.categoryId,
    price_minor: parsed.priceMinor,
    sort_order: parsed.sortOrder,
    active: parsed.active ? 1 : 0,
    image_path: null,
    created_at: timestamp,
    updated_at: timestamp,
  };

  database.transaction(() => {
    database
      .prepare(
        `INSERT INTO products (
          id, name, description, sku, category_id, price_minor, sort_order, active,
          image_path, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
      )
      .run(
        row.id,
        row.name,
        row.description,
        row.sku,
        row.category_id,
        row.price_minor,
        row.sort_order,
        row.active,
        row.created_at,
        row.updated_at,
      );
    recordAuditEvent(database, {
      actor: context.actor,
      action: "product.created",
      entityType: "product",
      entityId: row.id,
      metadata: { name: row.name, priceMinor: row.price_minor },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return hydrateProducts(database, [row])[0];
}

export function updateProduct(
  database: SqliteDatabase,
  productId: string,
  input: unknown,
  context: CatalogMutationContext,
): Product {
  const patch = parseUpdateProduct(input);
  const existing = getProductRow(database, productId);
  if (!existing) throw new ServiceError(404, "product_not_found", "Product not found");
  if (patch.categoryId !== undefined) assertCategoryExists(database, patch.categoryId);

  const timestamp = (context.now ?? new Date()).toISOString();
  const next: ProductRow = {
    ...existing,
    name: patch.name ?? existing.name,
    description: patch.description ?? existing.description,
    sku: patch.sku !== undefined ? patch.sku : existing.sku,
    category_id: patch.categoryId !== undefined ? patch.categoryId : existing.category_id,
    price_minor: patch.priceMinor ?? existing.price_minor,
    sort_order: patch.sortOrder ?? existing.sort_order,
    active: patch.active !== undefined ? (patch.active ? 1 : 0) : existing.active,
    updated_at: timestamp,
  };

  database.transaction(() => {
    database
      .prepare(
        `UPDATE products SET
          name = ?, description = ?, sku = ?, category_id = ?, price_minor = ?,
          sort_order = ?, active = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        next.name,
        next.description,
        next.sku,
        next.category_id,
        next.price_minor,
        next.sort_order,
        next.active,
        next.updated_at,
        productId,
      );
    recordAuditEvent(database, {
      actor: context.actor,
      action: "product.updated",
      entityType: "product",
      entityId: productId,
      metadata: { changed: Object.keys(patch), name: next.name },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return hydrateProducts(database, [next])[0];
}

export function deleteProduct(
  database: SqliteDatabase,
  mediaDir: string,
  productId: string,
  context: CatalogMutationContext,
): void {
  const existing = getProductRow(database, productId);
  if (!existing) throw new ServiceError(404, "product_not_found", "Product not found");

  const timestamp = (context.now ?? new Date()).toISOString();
  database.transaction(() => {
    database.prepare("DELETE FROM products WHERE id = ?").run(productId);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "product.deleted",
      entityType: "product",
      entityId: productId,
      metadata: { name: existing.name },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  deleteProductImageFile(mediaDir, existing.image_path);
}

function getVariantRow(
  database: SqliteDatabase,
  productId: string,
  variantId: string,
): VariantRow | undefined {
  return database
    .prepare("SELECT * FROM product_variants WHERE id = ? AND product_id = ?")
    .get(variantId, productId) as VariantRow | undefined;
}

export function createVariant(
  database: SqliteDatabase,
  productId: string,
  input: unknown,
  context: CatalogMutationContext,
): ProductVariant {
  if (!getProductRow(database, productId)) {
    throw new ServiceError(404, "product_not_found", "Product not found");
  }
  const parsed = parseCreateVariant(input);
  const timestamp = (context.now ?? new Date()).toISOString();
  const row: VariantRow = {
    id: randomUUID(),
    product_id: productId,
    name: parsed.name,
    price_minor: parsed.priceMinor,
    sort_order: parsed.sortOrder,
    active: parsed.active ? 1 : 0,
    created_at: timestamp,
    updated_at: timestamp,
  };

  database.transaction(() => {
    database
      .prepare(
        `INSERT INTO product_variants (
          id, product_id, name, price_minor, sort_order, active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        row.id,
        row.product_id,
        row.name,
        row.price_minor,
        row.sort_order,
        row.active,
        row.created_at,
        row.updated_at,
      );
    recordAuditEvent(database, {
      actor: context.actor,
      action: "variant.created",
      entityType: "variant",
      entityId: row.id,
      metadata: { productId, name: row.name },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return mapVariant(row);
}

export function updateVariant(
  database: SqliteDatabase,
  productId: string,
  variantId: string,
  input: unknown,
  context: CatalogMutationContext,
): ProductVariant {
  const patch = parseUpdateVariant(input);
  const existing = getVariantRow(database, productId, variantId);
  if (!existing) throw new ServiceError(404, "variant_not_found", "Variant not found");

  const next: ProductVariant = {
    ...mapVariant(existing),
    ...patch,
    updatedAt: (context.now ?? new Date()).toISOString(),
  };

  database.transaction(() => {
    database
      .prepare(
        `UPDATE product_variants
         SET name = ?, price_minor = ?, sort_order = ?, active = ?, updated_at = ?
         WHERE id = ? AND product_id = ?`,
      )
      .run(
        next.name,
        next.priceMinor,
        next.sortOrder,
        next.active ? 1 : 0,
        next.updatedAt,
        variantId,
        productId,
      );
    recordAuditEvent(database, {
      actor: context.actor,
      action: "variant.updated",
      entityType: "variant",
      entityId: variantId,
      metadata: { productId, changed: Object.keys(patch), name: next.name },
      operationId: context.operationId,
      createdAt: next.updatedAt,
    });
  })();

  return next;
}

export function deleteVariant(
  database: SqliteDatabase,
  productId: string,
  variantId: string,
  context: CatalogMutationContext,
): void {
  const existing = getVariantRow(database, productId, variantId);
  if (!existing) throw new ServiceError(404, "variant_not_found", "Variant not found");

  const timestamp = (context.now ?? new Date()).toISOString();
  database.transaction(() => {
    database
      .prepare("DELETE FROM product_variants WHERE id = ? AND product_id = ?")
      .run(variantId, productId);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "variant.deleted",
      entityType: "variant",
      entityId: variantId,
      metadata: { productId, name: existing.name },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();
}

export function setProductAddonGroups(
  database: SqliteDatabase,
  productId: string,
  input: unknown,
  context: CatalogMutationContext,
): Product {
  const existing = getProductRow(database, productId);
  if (!existing) throw new ServiceError(404, "product_not_found", "Product not found");
  const parsed = parseAddonGroupIdsInput(input);

  const missing: string[] = [];
  for (const groupId of parsed.addonGroupIds) {
    const row = database.prepare("SELECT id FROM addon_groups WHERE id = ?").get(groupId);
    if (!row) missing.push(groupId);
  }
  if (missing.length > 0) {
    throw new ValidationError([
      { field: "addonGroupIds", message: `Unknown add-on groups: ${missing.join(", ")}` },
    ]);
  }

  const timestamp = (context.now ?? new Date()).toISOString();
  database.transaction(() => {
    database.prepare("DELETE FROM product_addon_groups WHERE product_id = ?").run(productId);
    const insert = database.prepare(
      "INSERT INTO product_addon_groups (product_id, group_id, sort_order) VALUES (?, ?, ?)",
    );
    parsed.addonGroupIds.forEach((groupId, index) => insert.run(productId, groupId, index));
    database.prepare("UPDATE products SET updated_at = ? WHERE id = ?").run(timestamp, productId);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "product.addon_groups_updated",
      entityType: "product",
      entityId: productId,
      metadata: { addonGroupIds: parsed.addonGroupIds },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return getProductById(database, productId) as Product;
}

export async function setProductImage(
  database: SqliteDatabase,
  mediaDir: string,
  productId: string,
  input: unknown,
  context: CatalogMutationContext,
): Promise<Product> {
  const existing = getProductRow(database, productId);
  if (!existing) throw new ServiceError(404, "product_not_found", "Product not found");

  const stored = await saveProductImage(mediaDir, input);
  const timestamp = (context.now ?? new Date()).toISOString();

  try {
    database.transaction(() => {
      database
        .prepare("UPDATE products SET image_path = ?, updated_at = ? WHERE id = ?")
        .run(stored.fileName, timestamp, productId);
      recordAuditEvent(database, {
        actor: context.actor,
        action: "product.image_updated",
        entityType: "product",
        entityId: productId,
        metadata: { fileName: stored.fileName },
        operationId: context.operationId,
        createdAt: timestamp,
      });
    })();
  } catch (error) {
    deleteProductImageFile(mediaDir, stored.fileName);
    throw error;
  }

  if (existing.image_path && existing.image_path !== stored.fileName) {
    deleteProductImageFile(mediaDir, existing.image_path);
  }
  return getProductById(database, productId) as Product;
}

export function removeProductImage(
  database: SqliteDatabase,
  mediaDir: string,
  productId: string,
  context: CatalogMutationContext,
): Product {
  const existing = getProductRow(database, productId);
  if (!existing) throw new ServiceError(404, "product_not_found", "Product not found");
  if (!existing.image_path) return getProductById(database, productId) as Product;

  const timestamp = (context.now ?? new Date()).toISOString();
  database.transaction(() => {
    database
      .prepare("UPDATE products SET image_path = NULL, updated_at = ? WHERE id = ?")
      .run(timestamp, productId);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "product.image_removed",
      entityType: "product",
      entityId: productId,
      metadata: { fileName: existing.image_path },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  deleteProductImageFile(mediaDir, existing.image_path);
  return getProductById(database, productId) as Product;
}
