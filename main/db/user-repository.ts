import type { PublicUser, UserRole } from "../../shared/auth";
import type { SqliteDatabase } from "./connection";

export interface UserRow {
  id: string;
  username: string;
  display_name: string;
  role: UserRole;
  password_hash: string;
  pin_hash: string | null;
  active: number;
  created_at: string;
  updated_at: string;
  last_login_at: string | null;
}

export interface NewUserRow {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  passwordHash: string;
  pinHash: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

export function getUserByUsername(database: SqliteDatabase, username: string): UserRow | undefined {
  return database.prepare("SELECT * FROM users WHERE username = ?").get(username) as
    | UserRow
    | undefined;
}

export function getUserById(database: SqliteDatabase, id: string): UserRow | undefined {
  return database.prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow | undefined;
}

export function listUserRows(database: SqliteDatabase): UserRow[] {
  return database
    .prepare("SELECT * FROM users ORDER BY created_at ASC, username ASC")
    .all() as UserRow[];
}

export function countUsers(database: SqliteDatabase): number {
  const row = database.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number };
  return row.count;
}

export function countActiveOwners(database: SqliteDatabase): number {
  const row = database
    .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'owner' AND active = 1")
    .get() as { count: number };
  return row.count;
}

export function insertUserRow(database: SqliteDatabase, user: NewUserRow): void {
  database
    .prepare(
      `INSERT INTO users (
        id, username, display_name, role, password_hash, pin_hash, active,
        created_at, updated_at, last_login_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      user.id,
      user.username,
      user.displayName,
      user.role,
      user.passwordHash,
      user.pinHash,
      user.active ? 1 : 0,
      user.createdAt,
      user.updatedAt,
      user.lastLoginAt,
    );
}

export function saveUserRow(database: SqliteDatabase, user: UserRow): void {
  database
    .prepare(
      `UPDATE users SET
        username = ?, display_name = ?, role = ?, password_hash = ?, pin_hash = ?,
        active = ?, created_at = ?, updated_at = ?, last_login_at = ?
       WHERE id = ?`,
    )
    .run(
      user.username,
      user.display_name,
      user.role,
      user.password_hash,
      user.pin_hash,
      user.active,
      user.created_at,
      user.updated_at,
      user.last_login_at,
      user.id,
    );
}

export function setLastLoginAt(
  database: SqliteDatabase,
  userId: string,
  lastLoginAt: string,
): void {
  database.prepare("UPDATE users SET last_login_at = ? WHERE id = ?").run(lastLoginAt, userId);
}

export function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    active: row.active === 1,
    hasPin: row.pin_hash !== null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastLoginAt: row.last_login_at,
  };
}
