import { randomUUID } from "node:crypto";
import type { PublicUser } from "../../../shared/auth";
import {
  parseCustomerInput,
  parseCustomerListQuery,
  parseUpdateCustomerInput,
  type Customer,
  type CustomerDetail,
} from "../../../shared/customers";
import type { SqliteDatabase } from "../../db/connection";
import { recordAuditEvent } from "../audit-log";
import { ServiceError } from "../service-error";
import { listCustomerLoyaltyEntries } from "./loyalty-service";

export interface CustomerMutationContext {
  actor: PublicUser;
  operationId?: string;
  now?: Date;
}

interface CustomerRow {
  id: string;
  name: string;
  phone: string;
  email: string;
  notes: string;
  active: number;
  loyalty_points: number;
  created_at: string;
  updated_at: string;
  completed_orders: number;
  total_spent_minor: number;
  last_order_at: string | null;
}

const CUSTOMER_SELECT = `
  SELECT c.*,
    (SELECT COUNT(*) FROM orders o
     WHERE o.customer_id = c.id AND o.status = 'completed') AS completed_orders,
    COALESCE((SELECT SUM(o.total_minor) FROM orders o
     WHERE o.customer_id = c.id AND o.status = 'completed'), 0) AS total_spent_minor,
    (SELECT MAX(o.completed_at) FROM orders o
     WHERE o.customer_id = c.id AND o.status = 'completed') AS last_order_at
  FROM customers c
`;

function mapCustomer(row: CustomerRow): Customer {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    email: row.email,
    notes: row.notes,
    active: row.active === 1,
    loyaltyPoints: row.loyalty_points,
    completedOrdersCount: row.completed_orders,
    totalSpentMinor: row.total_spent_minor,
    lastOrderAt: row.last_order_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function getCustomerRow(database: SqliteDatabase, customerId: string): CustomerRow | undefined {
  return database.prepare(`${CUSTOMER_SELECT} WHERE c.id = ?`).get(customerId) as
    | CustomerRow
    | undefined;
}

function requireCustomerRow(database: SqliteDatabase, customerId: string): CustomerRow {
  const row = getCustomerRow(database, customerId);
  if (!row) throw new ServiceError(404, "customer_not_found", "Customer not found");
  return row;
}

function assertPhoneAvailable(database: SqliteDatabase, phone: string, excludeId?: string): void {
  const existing = excludeId
    ? database
        .prepare("SELECT id FROM customers WHERE phone = ? COLLATE NOCASE AND id <> ?")
        .get(phone, excludeId)
    : database.prepare("SELECT id FROM customers WHERE phone = ? COLLATE NOCASE").get(phone);
  if (existing) {
    throw new ServiceError(409, "customer_phone_taken", "Phone number is already in use");
  }
}

export function listCustomers(database: SqliteDatabase, rawQuery: unknown): Customer[] {
  const query = parseCustomerListQuery(rawQuery);
  const conditions: string[] = [];
  const parameters: string[] = [];

  if (query.search) {
    conditions.push(
      `(instr(lower(c.name), lower(?)) > 0 OR instr(lower(c.phone), lower(?)) > 0 OR instr(lower(c.email), lower(?)) > 0)`,
    );
    parameters.push(query.search, query.search, query.search);
  }
  if (query.active !== undefined) {
    conditions.push("c.active = ?");
    parameters.push(query.active ? "1" : "0");
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const rows = database
    .prepare(`${CUSTOMER_SELECT} ${where} ORDER BY c.name COLLATE NOCASE ASC, c.created_at ASC`)
    .all(...parameters) as CustomerRow[];
  return rows.map(mapCustomer);
}

export function getCustomerDetail(database: SqliteDatabase, customerId: string): CustomerDetail {
  const row = requireCustomerRow(database, customerId);
  return {
    ...mapCustomer(row),
    loyaltyEntries: listCustomerLoyaltyEntries(database, customerId),
  };
}

export function createCustomer(
  database: SqliteDatabase,
  input: unknown,
  context: CustomerMutationContext,
): CustomerDetail {
  const parsed = parseCustomerInput(input);
  const timestamp = (context.now ?? new Date()).toISOString();
  const id = randomUUID();

  database.transaction(() => {
    assertPhoneAvailable(database, parsed.phone);
    database
      .prepare(
        `INSERT INTO customers (
          id, name, phone, email, notes, active, loyalty_points, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      )
      .run(
        id,
        parsed.name,
        parsed.phone,
        parsed.email,
        parsed.notes,
        parsed.active ? 1 : 0,
        timestamp,
        timestamp,
      );
    recordAuditEvent(database, {
      actor: context.actor,
      action: "customer.created",
      entityType: "customer",
      entityId: id,
      metadata: { name: parsed.name, phone: parsed.phone },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return getCustomerDetail(database, id);
}

export function updateCustomer(
  database: SqliteDatabase,
  customerId: string,
  input: unknown,
  context: CustomerMutationContext,
): CustomerDetail {
  const patch = parseUpdateCustomerInput(input);
  const timestamp = (context.now ?? new Date()).toISOString();

  database.transaction(() => {
    const row = requireCustomerRow(database, customerId);
    const nextName = patch.name ?? row.name;
    const nextPhone = patch.phone ?? row.phone;
    const nextEmail = patch.email ?? row.email;
    const nextNotes = patch.notes ?? row.notes;
    const nextActive = patch.active === undefined ? row.active === 1 : patch.active;

    if (patch.phone !== undefined) assertPhoneAvailable(database, patch.phone, customerId);

    database
      .prepare(
        `UPDATE customers SET
          name = ?, phone = ?, email = ?, notes = ?, active = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(nextName, nextPhone, nextEmail, nextNotes, nextActive ? 1 : 0, timestamp, customerId);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "customer.updated",
      entityType: "customer",
      entityId: customerId,
      metadata: { name: nextName, changed: Object.keys(patch) },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return getCustomerDetail(database, customerId);
}

export function deleteCustomer(
  database: SqliteDatabase,
  customerId: string,
  context: CustomerMutationContext,
): void {
  const timestamp = (context.now ?? new Date()).toISOString();

  database.transaction(() => {
    const row = requireCustomerRow(database, customerId);
    const orderCount = database
      .prepare("SELECT COUNT(*) AS count FROM orders WHERE customer_id = ?")
      .get(customerId) as { count: number };
    if (orderCount.count > 0) {
      throw new ServiceError(
        409,
        "customer_has_orders",
        "Customer has orders and cannot be deleted; deactivate the customer instead",
      );
    }
    database.prepare("DELETE FROM customers WHERE id = ?").run(customerId);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "customer.deleted",
      entityType: "customer",
      entityId: customerId,
      metadata: { name: row.name, phone: row.phone },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();
}
