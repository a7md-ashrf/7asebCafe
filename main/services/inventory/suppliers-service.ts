import { randomUUID } from "node:crypto";
import {
  parseSupplierInput,
  parseSupplierListQuery,
  parseUpdateSupplierInput,
  type Supplier,
} from "../../../shared/inventory";
import type { SqliteDatabase } from "../../db/connection";
import { recordAuditEvent } from "../audit-log";
import { ServiceError } from "../service-error";
import type { InventoryMutationContext } from "./context";

interface SupplierRow {
  id: string;
  name: string;
  contact_name: string;
  phone: string;
  email: string;
  notes: string;
  active: number;
  created_at: string;
  updated_at: string;
  items_count: number;
}

const SUPPLIER_SELECT = `
  SELECT s.*, (
    SELECT COUNT(*) FROM inventory_items i WHERE i.supplier_id = s.id
  ) AS items_count
  FROM suppliers s
`;

function mapSupplier(row: SupplierRow): Supplier {
  return {
    id: row.id,
    name: row.name,
    contactName: row.contact_name,
    phone: row.phone,
    email: row.email,
    notes: row.notes,
    active: row.active === 1,
    itemsCount: row.items_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function getSupplierRow(database: SqliteDatabase, supplierId: string): SupplierRow | undefined {
  return database.prepare(`${SUPPLIER_SELECT} WHERE s.id = ?`).get(supplierId) as
    | SupplierRow
    | undefined;
}

function requireSupplierRow(database: SqliteDatabase, supplierId: string): SupplierRow {
  const row = getSupplierRow(database, supplierId);
  if (!row) throw new ServiceError(404, "supplier_not_found", "Supplier not found");
  return row;
}

function assertNameAvailable(database: SqliteDatabase, name: string, excludeId?: string): void {
  const existing = excludeId
    ? database
        .prepare("SELECT id FROM suppliers WHERE name = ? COLLATE NOCASE AND id <> ?")
        .get(name, excludeId)
    : database.prepare("SELECT id FROM suppliers WHERE name = ? COLLATE NOCASE").get(name);
  if (existing)
    throw new ServiceError(409, "supplier_name_taken", "Supplier name is already in use");
}

export function listSuppliers(database: SqliteDatabase, rawQuery: unknown): Supplier[] {
  const query = parseSupplierListQuery(rawQuery);
  const conditions: string[] = [];
  const parameters: string[] = [];
  if (query.search) {
    conditions.push(
      `(instr(lower(s.name), lower(?)) > 0 OR instr(lower(s.contact_name), lower(?)) > 0 OR instr(lower(s.phone), lower(?)) > 0 OR instr(lower(s.email), lower(?)) > 0)`,
    );
    parameters.push(query.search, query.search, query.search, query.search);
  }
  if (query.active !== undefined) {
    conditions.push("s.active = ?");
    parameters.push(query.active ? "1" : "0");
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const rows = database
    .prepare(`${SUPPLIER_SELECT} ${where} ORDER BY s.active DESC, s.name COLLATE NOCASE ASC`)
    .all(...parameters) as SupplierRow[];
  return rows.map(mapSupplier);
}

export function createSupplier(
  database: SqliteDatabase,
  input: unknown,
  context: InventoryMutationContext,
): Supplier {
  const parsed = parseSupplierInput(input);
  const timestamp = (context.now ?? new Date()).toISOString();
  const id = randomUUID();

  database.transaction(() => {
    assertNameAvailable(database, parsed.name);
    database
      .prepare(
        `INSERT INTO suppliers (
          id, name, contact_name, phone, email, notes, active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        parsed.name,
        parsed.contactName,
        parsed.phone,
        parsed.email,
        parsed.notes,
        parsed.active ? 1 : 0,
        timestamp,
        timestamp,
      );
    recordAuditEvent(database, {
      actor: context.actor,
      action: "supplier.created",
      entityType: "supplier",
      entityId: id,
      metadata: { name: parsed.name },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return mapSupplier(requireSupplierRow(database, id));
}

export function updateSupplier(
  database: SqliteDatabase,
  supplierId: string,
  input: unknown,
  context: InventoryMutationContext,
): Supplier {
  const patch = parseUpdateSupplierInput(input);
  const timestamp = (context.now ?? new Date()).toISOString();

  database.transaction(() => {
    const row = requireSupplierRow(database, supplierId);
    const nextName = patch.name ?? row.name;
    const nextContactName = patch.contactName ?? row.contact_name;
    const nextPhone = patch.phone ?? row.phone;
    const nextEmail = patch.email ?? row.email;
    const nextNotes = patch.notes ?? row.notes;
    const nextActive = patch.active === undefined ? row.active === 1 : patch.active;

    if (patch.name !== undefined) assertNameAvailable(database, patch.name, supplierId);

    database
      .prepare(
        `UPDATE suppliers SET
          name = ?, contact_name = ?, phone = ?, email = ?, notes = ?, active = ?,
          updated_at = ?
         WHERE id = ?`,
      )
      .run(
        nextName,
        nextContactName,
        nextPhone,
        nextEmail,
        nextNotes,
        nextActive ? 1 : 0,
        timestamp,
        supplierId,
      );
    recordAuditEvent(database, {
      actor: context.actor,
      action: "supplier.updated",
      entityType: "supplier",
      entityId: supplierId,
      metadata: { name: nextName, changed: Object.keys(patch) },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return mapSupplier(requireSupplierRow(database, supplierId));
}

export function deleteSupplier(
  database: SqliteDatabase,
  supplierId: string,
  context: InventoryMutationContext,
): void {
  const timestamp = (context.now ?? new Date()).toISOString();

  database.transaction(() => {
    const row = requireSupplierRow(database, supplierId);
    database.prepare("DELETE FROM suppliers WHERE id = ?").run(supplierId);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "supplier.deleted",
      entityType: "supplier",
      entityId: supplierId,
      metadata: { name: row.name },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();
}
