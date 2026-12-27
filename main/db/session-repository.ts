import type { SqliteDatabase } from "./connection";

export interface SessionRow {
  id: string;
  user_id: string;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
}

export interface NewSession {
  id: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
}

export function insertSession(database: SqliteDatabase, session: NewSession): void {
  database
    .prepare(
      "INSERT INTO sessions (id, user_id, created_at, expires_at, revoked_at) VALUES (?, ?, ?, ?, NULL)",
    )
    .run(session.id, session.userId, session.createdAt, session.expiresAt);
}

export function getSessionById(
  database: SqliteDatabase,
  sessionId: string,
): SessionRow | undefined {
  return database.prepare("SELECT * FROM sessions WHERE id = ?").get(sessionId) as
    | SessionRow
    | undefined;
}

export function revokeSession(
  database: SqliteDatabase,
  sessionId: string,
  revokedAt: string,
): void {
  database
    .prepare("UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL")
    .run(revokedAt, sessionId);
}

export function revokeUserSessions(
  database: SqliteDatabase,
  userId: string,
  revokedAt: string,
): void {
  database
    .prepare("UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL")
    .run(revokedAt, userId);
}
