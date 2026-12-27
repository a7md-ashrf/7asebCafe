import { randomUUID } from "node:crypto";
import type { PublicUser } from "../../../shared/auth";
import {
  parsePaymentMethodInput,
  parseUpdatePaymentMethodInput,
  type PaymentMethod,
  type PaymentMethodKind,
} from "../../../shared/payments";
import type { SqliteDatabase } from "../../db/connection";
import { recordAuditEvent } from "../audit-log";
import { ServiceError } from "../service-error";

export interface PaymentMethodMutationContext {
  actor: PublicUser;
  operationId?: string;
  now?: Date;
}

interface PaymentMethodRow {
  id: string;
  name: string;
  kind: PaymentMethodKind;
  active: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

function mapPaymentMethod(row: PaymentMethodRow): PaymentMethod {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    active: row.active === 1,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function getPaymentMethodRow(
  database: SqliteDatabase,
  methodId: string,
): PaymentMethodRow | undefined {
  return database.prepare("SELECT * FROM payment_methods WHERE id = ?").get(methodId) as
    | PaymentMethodRow
    | undefined;
}

function assertUniqueName(database: SqliteDatabase, name: string, excludeId?: string): void {
  const existing = excludeId
    ? database
        .prepare("SELECT id FROM payment_methods WHERE name = ? COLLATE NOCASE AND id <> ?")
        .get(name, excludeId)
    : database.prepare("SELECT id FROM payment_methods WHERE name = ? COLLATE NOCASE").get(name);
  if (existing) {
    throw new ServiceError(409, "payment_method_name_taken", "Payment method name is already used");
  }
}

function requirePaymentMethodRow(database: SqliteDatabase, methodId: string): PaymentMethodRow {
  const row = getPaymentMethodRow(database, methodId);
  if (!row) throw new ServiceError(404, "payment_method_not_found", "Payment method not found");
  return row;
}

export function listPaymentMethods(database: SqliteDatabase): PaymentMethod[] {
  const rows = database
    .prepare("SELECT * FROM payment_methods ORDER BY sort_order ASC, name COLLATE NOCASE ASC")
    .all() as PaymentMethodRow[];
  return rows.map(mapPaymentMethod);
}

export function getPaymentMethodById(
  database: SqliteDatabase,
  methodId: string,
): PaymentMethod | undefined {
  const row = getPaymentMethodRow(database, methodId);
  return row ? mapPaymentMethod(row) : undefined;
}

export function createPaymentMethod(
  database: SqliteDatabase,
  input: unknown,
  context: PaymentMethodMutationContext,
): PaymentMethod {
  const parsed = parsePaymentMethodInput(input);
  const timestamp = (context.now ?? new Date()).toISOString();
  const id = randomUUID();

  database.transaction(() => {
    assertUniqueName(database, parsed.name);
    database
      .prepare(
        `INSERT INTO payment_methods (
          id, name, kind, active, sort_order, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        parsed.name,
        parsed.kind,
        parsed.active ? 1 : 0,
        parsed.sortOrder,
        timestamp,
        timestamp,
      );
    recordAuditEvent(database, {
      actor: context.actor,
      action: "payment_method.created",
      entityType: "payment_method",
      entityId: id,
      metadata: { name: parsed.name, kind: parsed.kind },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return getPaymentMethodById(database, id) as PaymentMethod;
}

export function updatePaymentMethod(
  database: SqliteDatabase,
  methodId: string,
  input: unknown,
  context: PaymentMethodMutationContext,
): PaymentMethod {
  const patch = parseUpdatePaymentMethodInput(input);
  const timestamp = (context.now ?? new Date()).toISOString();

  database.transaction(() => {
    const row = requirePaymentMethodRow(database, methodId);
    const nextName = patch.name ?? row.name;
    const nextKind = patch.kind ?? row.kind;
    const nextActive = patch.active === undefined ? row.active === 1 : patch.active;
    const nextSortOrder = patch.sortOrder ?? row.sort_order;

    if (patch.name !== undefined) assertUniqueName(database, patch.name, methodId);

    database
      .prepare(
        `UPDATE payment_methods SET
          name = ?, kind = ?, active = ?, sort_order = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(nextName, nextKind, nextActive ? 1 : 0, nextSortOrder, timestamp, methodId);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "payment_method.updated",
      entityType: "payment_method",
      entityId: methodId,
      metadata: {
        name: nextName,
        kind: nextKind,
        changed: Object.keys(patch),
      },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return getPaymentMethodById(database, methodId) as PaymentMethod;
}

export function deletePaymentMethod(
  database: SqliteDatabase,
  methodId: string,
  context: PaymentMethodMutationContext,
): void {
  const timestamp = (context.now ?? new Date()).toISOString();

  database.transaction(() => {
    const row = requirePaymentMethodRow(database, methodId);
    database.prepare("DELETE FROM payment_methods WHERE id = ?").run(methodId);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "payment_method.deleted",
      entityType: "payment_method",
      entityId: methodId,
      metadata: { name: row.name, kind: row.kind },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();
}
