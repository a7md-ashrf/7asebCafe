import { randomUUID } from "node:crypto";
import type { PublicUser } from "../../../shared/auth";
import { ValidationError } from "../../../shared/errors";
import {
  parseCreateFloor,
  parseCreateTable,
  parseUpdateFloor,
  parseUpdateTable,
  type DiningTable,
  type Floor,
  type TableActiveOrder,
} from "../../../shared/tables";
import type { SqliteDatabase } from "../../db/connection";
import { recordAuditEvent } from "../audit-log";
import { ServiceError } from "../service-error";

export interface TableMutationContext {
  actor: PublicUser;
  operationId?: string;
  now?: Date;
}

interface FloorRow {
  id: string;
  name: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

interface TableRow {
  id: string;
  floor_id: string;
  name: string;
  seats: number;
  sort_order: number;
  active: number;
  created_at: string;
  updated_at: string;
  floor_name: string;
}

interface ActiveOrderRow {
  id: string;
  order_number: number;
  status: "open" | "held";
  table_id: string;
}

function mapFloor(row: FloorRow): Floor {
  return {
    id: row.id,
    name: row.name,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function getFloorRow(database: SqliteDatabase, floorId: string): FloorRow | undefined {
  return database.prepare("SELECT * FROM floors WHERE id = ?").get(floorId) as FloorRow | undefined;
}

function requireFloorRow(database: SqliteDatabase, floorId: string): FloorRow {
  const row = getFloorRow(database, floorId);
  if (!row) throw new ServiceError(404, "floor_not_found", "Floor not found");
  return row;
}

function getTableRow(database: SqliteDatabase, tableId: string): TableRow | undefined {
  return database
    .prepare(
      `SELECT t.*, f.name AS floor_name
       FROM dining_tables t
       JOIN floors f ON f.id = t.floor_id
       WHERE t.id = ?`,
    )
    .get(tableId) as TableRow | undefined;
}

function requireTableRow(database: SqliteDatabase, tableId: string): TableRow {
  const row = getTableRow(database, tableId);
  if (!row) throw new ServiceError(404, "table_not_found", "Table not found");
  return row;
}

function findActiveOrderForTable(
  database: SqliteDatabase,
  tableId: string,
): ActiveOrderRow | undefined {
  return database
    .prepare(
      `SELECT id, order_number, status, table_id FROM orders
       WHERE table_id = ? AND status IN ('open', 'held')
       LIMIT 1`,
    )
    .get(tableId) as ActiveOrderRow | undefined;
}

function hasActiveOrdersForTable(database: SqliteDatabase, tableId: string): boolean {
  return Boolean(findActiveOrderForTable(database, tableId));
}

function hasActiveOrdersForFloor(database: SqliteDatabase, floorId: string): boolean {
  const row = database
    .prepare(
      `SELECT o.id FROM orders o
       JOIN dining_tables t ON t.id = o.table_id
       WHERE t.floor_id = ? AND o.status IN ('open', 'held')
       LIMIT 1`,
    )
    .get(floorId);
  return Boolean(row);
}

function assertFloorNameAvailable(
  database: SqliteDatabase,
  name: string,
  excludeId?: string,
): void {
  const existing = excludeId
    ? database
        .prepare("SELECT id FROM floors WHERE name = ? COLLATE NOCASE AND id <> ?")
        .get(name, excludeId)
    : database.prepare("SELECT id FROM floors WHERE name = ? COLLATE NOCASE").get(name);
  if (existing) throw new ServiceError(409, "floor_name_taken", "Floor name is already in use");
}

function assertTableNameAvailable(
  database: SqliteDatabase,
  floorId: string,
  name: string,
  excludeId?: string,
): void {
  const existing = excludeId
    ? database
        .prepare(
          `SELECT id FROM dining_tables
           WHERE floor_id = ? AND name = ? COLLATE NOCASE AND id <> ?`,
        )
        .get(floorId, name, excludeId)
    : database
        .prepare("SELECT id FROM dining_tables WHERE floor_id = ? AND name = ? COLLATE NOCASE")
        .get(floorId, name);
  if (existing) throw new ServiceError(409, "table_name_taken", "Table name is already in use");
}

function assertFloorExists(database: SqliteDatabase, floorId: string): void {
  if (!getFloorRow(database, floorId)) {
    throw new ValidationError([{ field: "floorId", message: "Floor not found" }]);
  }
}

function mapTable(row: TableRow, activeOrder: ActiveOrderRow | undefined): DiningTable {
  const activeOrderSummary: TableActiveOrder | null = activeOrder
    ? { id: activeOrder.id, orderNumber: activeOrder.order_number, status: activeOrder.status }
    : null;
  const status = row.active !== 1 ? "inactive" : activeOrder ? "occupied" : "available";
  return {
    id: row.id,
    floorId: row.floor_id,
    floorName: row.floor_name,
    name: row.name,
    seats: row.seats,
    sortOrder: row.sort_order,
    active: row.active === 1,
    status,
    activeOrder: activeOrderSummary,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listFloors(database: SqliteDatabase): Floor[] {
  const rows = database
    .prepare("SELECT * FROM floors ORDER BY sort_order ASC, name COLLATE NOCASE ASC")
    .all() as FloorRow[];
  return rows.map(mapFloor);
}

export function listTables(database: SqliteDatabase): DiningTable[] {
  const rows = database
    .prepare(
      `SELECT t.*, f.name AS floor_name
       FROM dining_tables t
       JOIN floors f ON f.id = t.floor_id
       ORDER BY f.sort_order ASC, f.name COLLATE NOCASE ASC,
                t.sort_order ASC, t.name COLLATE NOCASE ASC`,
    )
    .all() as TableRow[];
  const activeOrders = database
    .prepare(
      `SELECT id, order_number, status, table_id FROM orders
       WHERE table_id IS NOT NULL AND status IN ('open', 'held')`,
    )
    .all() as ActiveOrderRow[];
  const orderByTable = new Map<string, ActiveOrderRow>();
  for (const order of activeOrders) orderByTable.set(order.table_id, order);
  return rows.map((row) => mapTable(row, orderByTable.get(row.id)));
}

function getDiningTableById(
  database: SqliteDatabase,
  tableId: string,
): DiningTable | undefined {
  const row = getTableRow(database, tableId);
  if (!row) return undefined;
  return mapTable(row, findActiveOrderForTable(database, tableId));
}

export function createFloor(
  database: SqliteDatabase,
  input: unknown,
  context: TableMutationContext,
): Floor {
  const parsed = parseCreateFloor(input);
  const timestamp = (context.now ?? new Date()).toISOString();
  const id = randomUUID();

  database.transaction(() => {
    assertFloorNameAvailable(database, parsed.name);
    database
      .prepare(
        `INSERT INTO floors (id, name, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(id, parsed.name, parsed.sortOrder, timestamp, timestamp);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "floor.created",
      entityType: "floor",
      entityId: id,
      metadata: { name: parsed.name },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return mapFloor(requireFloorRow(database, id));
}

export function updateFloor(
  database: SqliteDatabase,
  floorId: string,
  input: unknown,
  context: TableMutationContext,
): Floor {
  const patch = parseUpdateFloor(input);
  const timestamp = (context.now ?? new Date()).toISOString();

  database.transaction(() => {
    const row = requireFloorRow(database, floorId);
    const nextName = patch.name ?? row.name;
    const nextSortOrder = patch.sortOrder ?? row.sort_order;
    if (patch.name !== undefined) assertFloorNameAvailable(database, patch.name, floorId);

    database
      .prepare("UPDATE floors SET name = ?, sort_order = ?, updated_at = ? WHERE id = ?")
      .run(nextName, nextSortOrder, timestamp, floorId);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "floor.updated",
      entityType: "floor",
      entityId: floorId,
      metadata: { name: nextName, changed: Object.keys(patch) },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return mapFloor(requireFloorRow(database, floorId));
}

export function deleteFloor(
  database: SqliteDatabase,
  floorId: string,
  context: TableMutationContext,
): void {
  const timestamp = (context.now ?? new Date()).toISOString();

  database.transaction(() => {
    const row = requireFloorRow(database, floorId);
    if (hasActiveOrdersForFloor(database, floorId)) {
      throw new ServiceError(
        409,
        "floor_has_active_orders",
        "Floor has active table orders and cannot be deleted",
      );
    }
    const tableCount = database
      .prepare("SELECT COUNT(*) AS count FROM dining_tables WHERE floor_id = ?")
      .get(floorId) as { count: number };
    database.prepare("DELETE FROM floors WHERE id = ?").run(floorId);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "floor.deleted",
      entityType: "floor",
      entityId: floorId,
      metadata: { name: row.name, removedTables: tableCount.count },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();
}

export function createTable(
  database: SqliteDatabase,
  input: unknown,
  context: TableMutationContext,
): DiningTable {
  const parsed = parseCreateTable(input);
  const timestamp = (context.now ?? new Date()).toISOString();
  const id = randomUUID();

  database.transaction(() => {
    assertFloorExists(database, parsed.floorId);
    assertTableNameAvailable(database, parsed.floorId, parsed.name);
    database
      .prepare(
        `INSERT INTO dining_tables (
          id, floor_id, name, seats, sort_order, active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        parsed.floorId,
        parsed.name,
        parsed.seats,
        parsed.sortOrder,
        parsed.active ? 1 : 0,
        timestamp,
        timestamp,
      );
    recordAuditEvent(database, {
      actor: context.actor,
      action: "table.created",
      entityType: "table",
      entityId: id,
      metadata: { name: parsed.name, floorId: parsed.floorId, seats: parsed.seats },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return getDiningTableById(database, id) as DiningTable;
}

export function updateTable(
  database: SqliteDatabase,
  tableId: string,
  input: unknown,
  context: TableMutationContext,
): DiningTable {
  const patch = parseUpdateTable(input);
  const timestamp = (context.now ?? new Date()).toISOString();

  database.transaction(() => {
    const row = requireTableRow(database, tableId);
    const nextFloorId = patch.floorId ?? row.floor_id;
    const nextName = patch.name ?? row.name;
    const nextSeats = patch.seats ?? row.seats;
    const nextSortOrder = patch.sortOrder ?? row.sort_order;
    const nextActive = patch.active === undefined ? row.active === 1 : patch.active;

    if (patch.floorId !== undefined) assertFloorExists(database, patch.floorId);
    if (patch.name !== undefined || patch.floorId !== undefined) {
      assertTableNameAvailable(database, nextFloorId, nextName, tableId);
    }
    if (!nextActive && hasActiveOrdersForTable(database, tableId)) {
      throw new ServiceError(
        409,
        "table_has_active_orders",
        "Table has an active order and cannot be deactivated",
      );
    }

    database
      .prepare(
        `UPDATE dining_tables SET
          floor_id = ?, name = ?, seats = ?, sort_order = ?, active = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(nextFloorId, nextName, nextSeats, nextSortOrder, nextActive ? 1 : 0, timestamp, tableId);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "table.updated",
      entityType: "table",
      entityId: tableId,
      metadata: { name: nextName, floorId: nextFloorId, changed: Object.keys(patch) },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return getDiningTableById(database, tableId) as DiningTable;
}

export function deleteTable(
  database: SqliteDatabase,
  tableId: string,
  context: TableMutationContext,
): void {
  const timestamp = (context.now ?? new Date()).toISOString();

  database.transaction(() => {
    const row = requireTableRow(database, tableId);
    if (hasActiveOrdersForTable(database, tableId)) {
      throw new ServiceError(
        409,
        "table_has_active_orders",
        "Table has an active order and cannot be deleted",
      );
    }
    database.prepare("DELETE FROM dining_tables WHERE id = ?").run(tableId);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "table.deleted",
      entityType: "table",
      entityId: tableId,
      metadata: { name: row.name, floorId: row.floor_id },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();
}
