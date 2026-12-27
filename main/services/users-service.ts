import { randomUUID } from "node:crypto";
import { parseCreateUserInput, parseUpdateUserInput, type PublicUser } from "../../shared/auth";
import type { SqliteDatabase } from "../db/connection";
import { revokeUserSessions } from "../db/session-repository";
import {
  countActiveOwners,
  getUserById,
  getUserByUsername,
  insertUserRow,
  listUserRows,
  saveUserRow,
  toPublicUser,
  type UserRow,
} from "../db/user-repository";
import { recordAuditEvent } from "./audit-log";
import { hashSecret } from "./credentials";
import { ServiceError } from "./service-error";

export interface UserMutationContext {
  actor: PublicUser;
  operationId?: string;
  now?: Date;
}

function isUsernameConflict(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: string }).code === "SQLITE_CONSTRAINT_UNIQUE"
  );
}

export function listUsers(database: SqliteDatabase): PublicUser[] {
  return listUserRows(database).map(toPublicUser);
}

export async function createUser(
  database: SqliteDatabase,
  input: unknown,
  context: UserMutationContext,
): Promise<PublicUser> {
  const parsed = parseCreateUserInput(input);
  if (getUserByUsername(database, parsed.username)) {
    throw new ServiceError(409, "username_taken", "Username is already in use");
  }

  const now = context.now ?? new Date();
  const timestamp = now.toISOString();
  const passwordHash = await hashSecret(parsed.password);
  const pinHash = parsed.pin ? await hashSecret(parsed.pin) : null;
  const id = randomUUID();
  const row: UserRow = {
    id,
    username: parsed.username,
    display_name: parsed.displayName,
    role: parsed.role,
    password_hash: passwordHash,
    pin_hash: pinHash,
    active: 1,
    created_at: timestamp,
    updated_at: timestamp,
    last_login_at: null,
  };

  try {
    database.transaction(() => {
      insertUserRow(database, {
        id: row.id,
        username: row.username,
        displayName: row.display_name,
        role: row.role,
        passwordHash: row.password_hash,
        pinHash: row.pin_hash,
        active: true,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        lastLoginAt: null,
      });
      recordAuditEvent(database, {
        actor: context.actor,
        action: "user.created",
        entityType: "user",
        entityId: id,
        metadata: { username: parsed.username, role: parsed.role, hasPin: pinHash !== null },
        operationId: context.operationId,
        createdAt: timestamp,
      });
    })();
  } catch (error) {
    if (isUsernameConflict(error)) {
      throw new ServiceError(409, "username_taken", "Username is already in use");
    }
    throw error;
  }

  return toPublicUser(row);
}

export async function updateUser(
  database: SqliteDatabase,
  userId: string,
  input: unknown,
  context: UserMutationContext,
): Promise<PublicUser> {
  const parsed = parseUpdateUserInput(input);
  const existing = getUserById(database, userId);
  if (!existing) throw new ServiceError(404, "user_not_found", "User not found");

  const next: UserRow = { ...existing };
  if (parsed.displayName !== undefined) next.display_name = parsed.displayName;
  if (parsed.role !== undefined) next.role = parsed.role;
  if (parsed.active !== undefined) next.active = parsed.active ? 1 : 0;
  if (parsed.password !== undefined) next.password_hash = await hashSecret(parsed.password);
  if (parsed.pin === null) next.pin_hash = null;
  else if (parsed.pin !== undefined) next.pin_hash = await hashSecret(parsed.pin);

  if (existing.role === "owner" && existing.active === 1) {
    const removesActiveOwner = next.role !== "owner" || next.active === 0;
    if (removesActiveOwner && countActiveOwners(database) <= 1) {
      throw new ServiceError(409, "last_owner_protected", "At least one active owner is required");
    }
  }
  if (existing.id === context.actor.id && next.active === 0) {
    throw new ServiceError(409, "cannot_deactivate_self", "You cannot deactivate your own account");
  }

  const timestamp = (context.now ?? new Date()).toISOString();
  next.updated_at = timestamp;
  const changed = Object.keys(parsed);

  database.transaction(() => {
    saveUserRow(database, next);
    if (parsed.password !== undefined || next.active === 0) {
      revokeUserSessions(database, userId, timestamp);
    }
    recordAuditEvent(database, {
      actor: context.actor,
      action: "user.updated",
      entityType: "user",
      entityId: userId,
      metadata: { changed },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return toPublicUser(next);
}
