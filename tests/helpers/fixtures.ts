import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MIGRATIONS, openDatabase, runMigrations, type SqliteDatabase } from "../../main/db";

export function createStaticFixture(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sevenaseb-static-"));
  fs.writeFileSync(path.join(dir, "index.html"), "<!doctype html><title>POS_MARKER</title>");
  fs.mkdirSync(path.join(dir, "kds"));
  fs.writeFileSync(path.join(dir, "kds", "index.html"), "<!doctype html><title>KDS_MARKER</title>");
  fs.mkdirSync(path.join(dir, "server"));
  fs.writeFileSync(
    path.join(dir, "server", "index.html"),
    "<!doctype html><title>SERVER_MARKER</title>",
  );
  return dir;
}

export function createTestDatabase(): SqliteDatabase {
  const database = openDatabase(":memory:");
  runMigrations(database, MIGRATIONS);
  return database;
}
