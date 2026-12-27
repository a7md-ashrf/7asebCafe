import { ValidationError, type ValidationIssue } from "../../../shared/errors";
import type { ParsedAddonSelection } from "../../../shared/orders";
import type { SqliteDatabase } from "../../db/connection";
import { getProductById } from "../catalog/products-service";

export interface ResolvedAddon {
  addonId: string;
  addonName: string;
  priceMinor: number;
  quantity: number;
}

export interface ResolvedCatalogItem {
  productName: string;
  variantId: string | null;
  variantName: string | null;
  unitPriceMinor: number;
  addons: ResolvedAddon[];
}

export function resolveAddonSelections(
  database: SqliteDatabase,
  allowedGroupIds: readonly string[],
  selections: readonly ParsedAddonSelection[],
  issues: ValidationIssue[],
): ResolvedAddon[] {
  const resolved: ResolvedAddon[] = [];
  const lookup = database.prepare(
    `SELECT a.id, a.group_id, a.name, a.price_minor, a.active,
            g.active AS group_active
     FROM addons a
     JOIN addon_groups g ON g.id = a.group_id
     WHERE a.id = ?`,
  );
  const selectedCounts = new Map<string, number>();

  for (const selection of selections) {
    const row = lookup.get(selection.addonId) as
      | {
          id: string;
          group_id: string;
          name: string;
          price_minor: number;
          active: number;
          group_active: number;
        }
      | undefined;

    if (
      !row ||
      row.active !== 1 ||
      row.group_active !== 1 ||
      !allowedGroupIds.includes(row.group_id)
    ) {
      issues.push({
        field: "addons",
        message: "Add-on is not available for this product",
      });
      continue;
    }

    selectedCounts.set(row.group_id, (selectedCounts.get(row.group_id) ?? 0) + 1);
    resolved.push({
      addonId: row.id,
      addonName: row.name,
      priceMinor: row.price_minor,
      quantity: selection.quantity,
    });
  }

  const lookupGroup = database.prepare(
    `SELECT id, name, required, min_selections, max_selections
     FROM addon_groups
     WHERE id = ? AND active = 1`,
  );
  for (const groupId of allowedGroupIds) {
    const group = lookupGroup.get(groupId) as
      | {
          id: string;
          name: string;
          required: number;
          min_selections: number;
          max_selections: number | null;
        }
      | undefined;
    if (!group) continue;

    const count = selectedCounts.get(group.id) ?? 0;
    const minimum = Math.max(group.min_selections, group.required === 1 ? 1 : 0);
    if (count < minimum) {
      issues.push({
        field: "addons",
        message: `Group "${group.name}" requires at least ${minimum} selection(s)`,
      });
    }
    if (group.max_selections !== null && count > group.max_selections) {
      issues.push({
        field: "addons",
        message: `Group "${group.name}" allows at most ${group.max_selections} selection(s)`,
      });
    }
  }

  return resolved;
}

export function resolveCatalogItem(
  database: SqliteDatabase,
  productId: string,
  variantId: string | null,
  selections: readonly ParsedAddonSelection[],
): ResolvedCatalogItem {
  const issues: ValidationIssue[] = [];
  const product = getProductById(database, productId);

  if (!product || !product.active) {
    throw new ValidationError([{ field: "productId", message: "Product is not available" }]);
  }

  let variantName: string | null = null;
  let unitPriceMinor = product.priceMinor;
  if (variantId !== null) {
    const variant = product.variants.find((item) => item.id === variantId && item.active);
    if (!variant) {
      issues.push({ field: "variantId", message: "Variant is not available for this product" });
    } else {
      variantName = variant.name;
      unitPriceMinor = variant.priceMinor;
    }
  }

  const addons = resolveAddonSelections(database, product.addonGroupIds, selections, issues);
  if (issues.length > 0) throw new ValidationError(issues);

  return {
    productName: product.name,
    variantId,
    variantName,
    unitPriceMinor,
    addons,
  };
}
