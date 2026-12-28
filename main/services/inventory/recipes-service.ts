import { randomUUID } from "node:crypto";
import { ValidationError } from "../../../shared/errors";
import { parseRecipeInput, type ProductRecipe, type RecipeLine } from "../../../shared/inventory";
import type { SqliteDatabase } from "../../db/connection";
import { recordAuditEvent } from "../audit-log";
import { ServiceError } from "../service-error";
import type { InventoryMutationContext } from "./context";

interface RecipeRow {
  product_id: string;
  product_name: string;
  product_active: number;
  inventory_item_id: string;
  item_name: string;
  item_unit: string;
  quantity_milli: number;
}

const RECIPE_SELECT = `
  SELECT r.product_id, p.name AS product_name, p.active AS product_active,
    r.inventory_item_id, i.name AS item_name, i.unit AS item_unit, r.quantity_milli
  FROM product_recipe_items r
  JOIN products p ON p.id = r.product_id
  JOIN inventory_items i ON i.id = r.inventory_item_id
`;

function mapRecipeLine(row: RecipeRow): RecipeLine {
  return {
    itemId: row.inventory_item_id,
    itemName: row.item_name,
    itemUnit: row.item_unit,
    quantityMilli: row.quantity_milli,
  };
}

function groupRecipeRows(rows: RecipeRow[]): ProductRecipe[] {
  const recipes: ProductRecipe[] = [];
  const byProduct = new Map<string, ProductRecipe>();
  for (const row of rows) {
    let recipe = byProduct.get(row.product_id);
    if (!recipe) {
      recipe = {
        productId: row.product_id,
        productName: row.product_name,
        productActive: row.product_active === 1,
        lines: [],
      };
      byProduct.set(row.product_id, recipe);
      recipes.push(recipe);
    }
    recipe.lines.push(mapRecipeLine(row));
  }
  return recipes;
}

export function listProductRecipes(database: SqliteDatabase): ProductRecipe[] {
  const rows = database
    .prepare(`${RECIPE_SELECT} ORDER BY p.name COLLATE NOCASE ASC, i.name COLLATE NOCASE ASC`)
    .all() as RecipeRow[];
  return groupRecipeRows(rows);
}

export function getProductRecipe(
  database: SqliteDatabase,
  productId: string,
): ProductRecipe | null {
  const product = database
    .prepare("SELECT id, name, active FROM products WHERE id = ?")
    .get(productId) as { id: string; name: string; active: number } | undefined;
  if (!product) return null;
  const rows = database
    .prepare(`${RECIPE_SELECT} WHERE r.product_id = ? ORDER BY i.name COLLATE NOCASE ASC`)
    .all(productId) as RecipeRow[];
  return {
    productId: product.id,
    productName: product.name,
    productActive: product.active === 1,
    lines: rows.map(mapRecipeLine),
  };
}

export function replaceProductRecipe(
  database: SqliteDatabase,
  productId: string,
  input: unknown,
  context: InventoryMutationContext,
): ProductRecipe {
  const parsed = parseRecipeInput(input);
  const timestamp = (context.now ?? new Date()).toISOString();

  database.transaction(() => {
    const product = database
      .prepare("SELECT id, name FROM products WHERE id = ?")
      .get(productId) as { id: string; name: string } | undefined;
    if (!product) throw new ServiceError(404, "product_not_found", "Product not found");

    parsed.items.forEach((item, index) => {
      const existing = database
        .prepare("SELECT id FROM inventory_items WHERE id = ?")
        .get(item.itemId);
      if (!existing) {
        throw new ValidationError([
          {
            field: `items[${index}].itemId`,
            message: "Inventory item is not available",
          },
        ]);
      }
    });

    database.prepare("DELETE FROM product_recipe_items WHERE product_id = ?").run(productId);
    const insert = database.prepare(
      `INSERT INTO product_recipe_items (
        id, product_id, inventory_item_id, quantity_milli, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?)`,
    );
    for (const item of parsed.items) {
      insert.run(randomUUID(), productId, item.itemId, item.quantityMilli, timestamp, timestamp);
    }
    recordAuditEvent(database, {
      actor: context.actor,
      action: "inventory.recipe_updated",
      entityType: "product",
      entityId: productId,
      metadata: { productName: product.name, itemCount: parsed.items.length },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  const recipe = getProductRecipe(database, productId);
  if (!recipe) throw new ServiceError(404, "product_not_found", "Product not found");
  return recipe;
}
