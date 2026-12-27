import { USER_ROLES, type PublicUser, type UserRole } from "../../shared/auth";
import type { SqliteDatabase } from "../db/connection";

export interface AuditActor {
  id: string;
  username: string;
  role: UserRole;
}

export interface RecordAuditInput {
  actor?: Pick<PublicUser, "id" | "username" | "role"> | null;
  action: string;
  entityType?: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
  operationId?: string;
  createdAt?: string;
}

export interface AuditEvent {
  id: number;
  createdAt: string;
  actor: AuditActor | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  metadata: Record<string, unknown>;
  operationId: string | null;
}

interface AuditRow {
  id: number;
  created_at: string;
  actor_user_id: string | null;
  actor_username: string | null;
  actor_role: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: string | null;
  operation_id: string | null;
}

export interface ListAuditOptions {
  limit?: number;
  beforeId?: number;
}

function isUserRole(value: unknown): value is UserRole {
  return typeof value === "string" && (USER_ROLES as readonly string[]).includes(value);
}

function parseMetadata(raw: string | null): Record<string, unknown> {
  if (!raw) return {};

  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function mapAuditRow(row: AuditRow): AuditEvent {
  const actor =
    row.actor_user_id && row.actor_username && isUserRole(row.actor_role)
      ? { id: row.actor_user_id, username: row.actor_username, role: row.actor_role }
      : null;

  return {
    id: row.id,
    createdAt: row.created_at,
    actor,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    metadata: parseMetadata(row.metadata),
    operationId: row.operation_id,
  };
}

export function recordAuditEvent(database: SqliteDatabase, input: RecordAuditInput): void {
  const actor: AuditActor | null = input.actor
    ? { id: input.actor.id, username: input.actor.username, role: input.actor.role }
    : null;

  database
    .prepare(
      `INSERT INTO audit_log (
        created_at, actor_user_id, actor_username, actor_role,
        action, entity_type, entity_id, metadata, operation_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.createdAt ?? new Date().toISOString(),
      actor?.id ?? null,
      actor?.username ?? null,
      actor?.role ?? null,
      input.action,
      input.entityType ?? null,
      input.entityId ?? null,
      input.metadata ? JSON.stringify(input.metadata) : null,
      input.operationId ?? null,
    );
}

export function listAuditEvents(
  database: SqliteDatabase,
  options: ListAuditOptions = {},
): AuditEvent[] {
  const limit = options.limit ?? 50;
  const rows = options.beforeId
    ? (database
        .prepare("SELECT * FROM audit_log WHERE id < ? ORDER BY id DESC LIMIT ?")
        .all(options.beforeId, limit) as AuditRow[])
    : (database
        .prepare("SELECT * FROM audit_log ORDER BY id DESC LIMIT ?")
        .all(limit) as AuditRow[]);

  return rows.map(mapAuditRow);
}
