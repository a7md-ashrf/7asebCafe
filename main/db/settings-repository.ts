import type { SqliteDatabase } from "./connection";

export function getJsonSetting(database: SqliteDatabase, key: string): unknown {
  const row = database.prepare("SELECT value FROM settings WHERE key = ?").get(key) as
    | { value: string }
    | undefined;
  if (!row) return undefined;

  try {
    return JSON.parse(row.value) as unknown;
  } catch {
    return undefined;
  }
}

export function setJsonSetting(
  database: SqliteDatabase,
  key: string,
  value: unknown,
  now: () => Date = () => new Date(),
): void {
  database
    .prepare(
      `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    )
    .run(key, JSON.stringify(value), now().toISOString());
}
