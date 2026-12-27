import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

export type SqliteDatabase = Database.Database;

export function ensureDirectory(directoryPath: string): void {
  fs.mkdirSync(directoryPath, { recursive: true });
}

export function openDatabase(databasePath: string): SqliteDatabase {
  if (databasePath !== ":memory:") {
    ensureDirectory(path.dirname(path.resolve(databasePath)));
  }

  const database = new Database(databasePath, { timeout: 5000 });
  database.pragma("journal_mode = WAL");
  database.pragma("foreign_keys = ON");
  database.pragma("synchronous = NORMAL");
  database.pragma("busy_timeout = 5000");
  return database;
}

export function closeDatabase(database: SqliteDatabase): void {
  if (database.open) database.close();
}
