import { randomUUID } from "node:crypto";
import { ValidationError } from "../../../shared/errors";
import {
  deriveStockStatus,
  parseInventoryItemInput,
  parseInventoryListQuery,
  parseInventoryMovementInput,
  parseInventoryMovementListQuery,
  parseUpdateInventoryItemInput,
  type InventoryItem,
  type InventoryMovement,
  type InventoryMovementType,
} from "../../../shared/inventory";
import type { SqliteDatabase } from "../../db/connection";
import { recordAuditEvent } from "../audit-log";
import { ServiceError } from "../service-error";
import type { InventoryMutationContext } from "./context";

interface InventoryItemRow {
  id: string;
  name: string;
  unit: string;
  supplier_id: string | null;
  supplier_name: string | null;
  stock_milli: number;
  reorder_level_milli: number;
  active: number;
  notes: string;
  created_at: string;
  updated_at: string;
}

interface InventoryMovementRow {
  id: string;
  item_id: string;
  item_name: string;
  item_unit: string;
  movement_type: InventoryMovementType;
  quantity_delta_milli: number;
  note: string;
  order_id: string | null;
  created_by_user_id: string | null;
  created_at: string;
}

const ITEM_SELECT = `
  SELECT i.*, (
    SELECT name FROM suppliers s WHERE s.id = i.supplier_id
  ) AS supplier_name
  FROM inventory_items i
`;

const MOVEMENT_SELECT = `
  SELECT m.*, i.name AS item_name, i.unit AS item_unit
  FROM inventory_movements m
  JOIN inventory_items i ON i.id = m.item_id
`;

function mapItem(row: InventoryItemRow): InventoryItem {
  return {
    id: row.id,
    name: row.name,
    unit: row.unit,
    supplierId: row.supplier_id,
    supplierName: row.supplier_name,
    stockMilli: row.stock_milli,
    reorderLevelMilli: row.reorder_level_milli,
    active: row.active === 1,
    notes: row.notes,
    stockStatus: deriveStockStatus(row.stock_milli, row.reorder_level_milli),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapMovement(row: InventoryMovementRow): InventoryMovement {
  return {
    id: row.id,
    itemId: row.item_id,
    itemName: row.item_name,
    itemUnit: row.item_unit,
    movementType: row.movement_type,
    quantityDeltaMilli: row.quantity_delta_milli,
    note: row.note,
    orderId: row.order_id,
    createdByUserId: row.created_by_user_id,
    createdAt: row.created_at,
  };
}

function getItemRow(database: SqliteDatabase, itemId: string): InventoryItemRow | undefined {
  return database.prepare(`${ITEM_SELECT} WHERE i.id = ?`).get(itemId) as
    | InventoryItemRow
    | undefined;
}

function requireItemRow(database: SqliteDatabase, itemId: string): InventoryItemRow {
  const row = getItemRow(database, itemId);
  if (!row) throw new ServiceError(404, "inventory_item_not_found", "Inventory item not found");
  return row;
}

function getMovementRow(database: SqliteDatabase, movementId: string): InventoryMovementRow {
  const row = database.prepare(`${MOVEMENT_SELECT} WHERE m.id = ?`).get(movementId) as
    | InventoryMovementRow
    | undefined;
  if (!row) throw new ServiceError(404, "inventory_movement_not_found", "Movement not found");
  return row;
}

function assertItemNameAvailable(database: SqliteDatabase, name: string, excludeId?: string): void {
  const existing = excludeId
    ? database
        .prepare("SELECT id FROM inventory_items WHERE name = ? COLLATE NOCASE AND id <> ?")
        .get(name, excludeId)
    : database.prepare("SELECT id FROM inventory_items WHERE name = ? COLLATE NOCASE").get(name);
  if (existing) {
    throw new ServiceError(
      409,
      "inventory_item_name_taken",
      "Inventory item name is already in use",
    );
  }
}

function requireAssignableSupplier(database: SqliteDatabase, supplierId: string): void {
  const row = database.prepare("SELECT id, active FROM suppliers WHERE id = ?").get(supplierId) as
    | { id: string; active: number }
    | undefined;
  if (!row || row.active !== 1) {
    throw new ValidationError([{ field: "supplierId", message: "Supplier is not available" }]);
  }
}

function insertMovement(
  database: SqliteDatabase,
  values: {
    id: string;
    itemId: string;
    movementType: InventoryMovementType;
    quantityDeltaMilli: number;
    note: string;
    orderId: string | null;
    createdByUserId: string | null;
    createdAt: string;
  },
): void {
  database
    .prepare(
      `INSERT INTO inventory_movements (
        id, item_id, movement_type, quantity_delta_milli, note, order_id,
        created_by_user_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      values.id,
      values.itemId,
      values.movementType,
      values.quantityDeltaMilli,
      values.note,
      values.orderId,
      values.createdByUserId,
      values.createdAt,
    );
}

export function listInventoryItems(database: SqliteDatabase, rawQuery: unknown): InventoryItem[] {
  const query = parseInventoryListQuery(rawQuery);
  const conditions: string[] = [];
  const parameters: string[] = [];
  if (query.search) {
    conditions.push("(instr(lower(i.name), lower(?)) > 0 OR instr(lower(i.unit), lower(?)) > 0)");
    parameters.push(query.search, query.search);
  }
  if (query.active !== undefined) {
    conditions.push("i.active = ?");
    parameters.push(query.active ? "1" : "0");
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const rows = database
    .prepare(`${ITEM_SELECT} ${where} ORDER BY i.active DESC, i.name COLLATE NOCASE ASC`)
    .all(...parameters) as InventoryItemRow[];
  return rows.map(mapItem);
}

export function getInventoryItem(database: SqliteDatabase, itemId: string): InventoryItem {
  return mapItem(requireItemRow(database, itemId));
}

export function createInventoryItem(
  database: SqliteDatabase,
  input: unknown,
  context: InventoryMutationContext,
): InventoryItem {
  const parsed = parseInventoryItemInput(input);
  const timestamp = (context.now ?? new Date()).toISOString();
  const id = randomUUID();

  database.transaction(() => {
    assertItemNameAvailable(database, parsed.name);
    if (parsed.supplierId !== null) requireAssignableSupplier(database, parsed.supplierId);
    database
      .prepare(
        `INSERT INTO inventory_items (
          id, name, unit, supplier_id, stock_milli, reorder_level_milli,
          active, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        parsed.name,
        parsed.unit,
        parsed.supplierId,
        parsed.openingStockMilli,
        parsed.reorderLevelMilli,
        parsed.active ? 1 : 0,
        parsed.notes,
        timestamp,
        timestamp,
      );
    if (parsed.openingStockMilli > 0) {
      insertMovement(database, {
        id: randomUUID(),
        itemId: id,
        movementType: "opening",
        quantityDeltaMilli: parsed.openingStockMilli,
        note: "",
        orderId: null,
        createdByUserId: context.actor.id,
        createdAt: timestamp,
      });
    }
    recordAuditEvent(database, {
      actor: context.actor,
      action: "inventory.item_created",
      entityType: "inventory_item",
      entityId: id,
      metadata: {
        name: parsed.name,
        unit: parsed.unit,
        openingStockMilli: parsed.openingStockMilli,
      },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return getInventoryItem(database, id);
}

export function updateInventoryItem(
  database: SqliteDatabase,
  itemId: string,
  input: unknown,
  context: InventoryMutationContext,
): InventoryItem {
  const patch = parseUpdateInventoryItemInput(input);
  const timestamp = (context.now ?? new Date()).toISOString();

  database.transaction(() => {
    const row = requireItemRow(database, itemId);
    const nextName = patch.name ?? row.name;
    const nextUnit = patch.unit ?? row.unit;
    const nextSupplierId = patch.supplierId === undefined ? row.supplier_id : patch.supplierId;
    const nextReorderLevel = patch.reorderLevelMilli ?? row.reorder_level_milli;
    const nextNotes = patch.notes ?? row.notes;
    const nextActive = patch.active === undefined ? row.active === 1 : patch.active;

    if (patch.name !== undefined) assertItemNameAvailable(database, patch.name, itemId);
    if (patch.supplierId !== undefined && patch.supplierId !== null) {
      if (patch.supplierId !== row.supplier_id) {
        requireAssignableSupplier(database, patch.supplierId);
      }
    }

    database
      .prepare(
        `UPDATE inventory_items SET
          name = ?, unit = ?, supplier_id = ?, reorder_level_milli = ?,
          active = ?, notes = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        nextName,
        nextUnit,
        nextSupplierId,
        nextReorderLevel,
        nextActive ? 1 : 0,
        nextNotes,
        timestamp,
        itemId,
      );
    recordAuditEvent(database, {
      actor: context.actor,
      action: "inventory.item_updated",
      entityType: "inventory_item",
      entityId: itemId,
      metadata: { name: nextName, changed: Object.keys(patch) },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return getInventoryItem(database, itemId);
}

export function deleteInventoryItem(
  database: SqliteDatabase,
  itemId: string,
  context: InventoryMutationContext,
): void {
  const timestamp = (context.now ?? new Date()).toISOString();

  database.transaction(() => {
    const row = requireItemRow(database, itemId);
    const movementCount = database
      .prepare("SELECT COUNT(*) AS count FROM inventory_movements WHERE item_id = ?")
      .get(itemId) as { count: number };
    const recipeCount = database
      .prepare("SELECT COUNT(*) AS count FROM product_recipe_items WHERE inventory_item_id = ?")
      .get(itemId) as { count: number };
    if (movementCount.count > 0 || recipeCount.count > 0) {
      throw new ServiceError(
        409,
        "inventory_item_in_use",
        "Inventory item has movements or recipes and cannot be deleted; deactivate it instead",
      );
    }
    database.prepare("DELETE FROM inventory_items WHERE id = ?").run(itemId);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "inventory.item_deleted",
      entityType: "inventory_item",
      entityId: itemId,
      metadata: { name: row.name, unit: row.unit },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();
}

export function recordInventoryMovement(
  database: SqliteDatabase,
  itemId: string,
  input: unknown,
  context: InventoryMutationContext,
): { item: InventoryItem; movement: InventoryMovement } {
  const parsed = parseInventoryMovementInput(input);
  const timestamp = (context.now ?? new Date()).toISOString();
  const movementId = randomUUID();

  database.transaction(() => {
    const row = requireItemRow(database, itemId);
    const deltaMilli = parsed.type === "waste" ? -parsed.quantityMilli : parsed.quantityMilli;
    const nextStockMilli = row.stock_milli + deltaMilli;
    if (nextStockMilli < 0) {
      throw new ServiceError(
        409,
        "insufficient_stock",
        "Manual stock movements cannot reduce stock below zero",
      );
    }
    database
      .prepare("UPDATE inventory_items SET stock_milli = ?, updated_at = ? WHERE id = ?")
      .run(nextStockMilli, timestamp, itemId);
    insertMovement(database, {
      id: movementId,
      itemId,
      movementType: parsed.type,
      quantityDeltaMilli: deltaMilli,
      note: parsed.note,
      orderId: null,
      createdByUserId: context.actor.id,
      createdAt: timestamp,
    });
    recordAuditEvent(database, {
      actor: context.actor,
      action: "inventory.movement_recorded",
      entityType: "inventory_item",
      entityId: itemId,
      metadata: {
        name: row.name,
        type: parsed.type,
        quantityDeltaMilli: deltaMilli,
        balanceMilli: nextStockMilli,
      },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return {
    item: getInventoryItem(database, itemId),
    movement: mapMovement(getMovementRow(database, movementId)),
  };
}

export function listInventoryMovements(
  database: SqliteDatabase,
  rawQuery: unknown,
): InventoryMovement[] {
  const query = parseInventoryMovementListQuery(rawQuery);
  const conditions: string[] = [];
  const parameters: string[] = [];
  if (query.itemId) {
    conditions.push("m.item_id = ?");
    parameters.push(query.itemId);
  }
  if (query.type) {
    conditions.push("m.movement_type = ?");
    parameters.push(query.type);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const rows = database
    .prepare(`${MOVEMENT_SELECT} ${where} ORDER BY m.created_at DESC, m.rowid DESC LIMIT ?`)
    .all(...parameters, query.limit) as InventoryMovementRow[];
  return rows.map(mapMovement);
}
