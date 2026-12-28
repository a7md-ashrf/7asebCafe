import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  closeDatabase,
  DatabaseVersionError,
  getCurrentSchemaVersion,
  inspectBackupFile,
  MigrationRegistryError,
  MIGRATIONS,
  openApplicationDatabase,
  openDatabase,
  runMigrations,
  type Migration,
} from "../main/db";
import { createLogger } from "../main/logging/logger";

const fixedClock = () => new Date("2026-01-02T03:04:05.000Z");
const silentLogger = createLogger("test", () => {});

function makeTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "sevenaseb-db-"));
}

function listTables(database: ReturnType<typeof openDatabase>): string[] {
  return (
    database
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all() as Array<{ name: string }>
  ).map((row) => row.name);
}

const baseMigrationV1: Migration = {
  version: 1,
  name: "base",
  up(database) {
    database.exec(`
      CREATE TABLE app_meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
      CREATE TABLE settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE items (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL);
    `);
  },
};

const addNoteMigrationV2: Migration = {
  version: 2,
  name: "add-note",
  up(database) {
    database.exec("ALTER TABLE items ADD COLUMN note TEXT NOT NULL DEFAULT ''");
  },
};

test("openDatabase configures WAL, foreign keys, and busy timeout", () => {
  const tempDir = makeTempDir();
  const database = openDatabase(path.join(tempDir, "nested", "test.db"));
  try {
    assert.equal(database.pragma("journal_mode", { simple: true }), "wal");
    assert.equal(database.pragma("foreign_keys", { simple: true }), 1);
    assert.equal(database.pragma("busy_timeout", { simple: true }), 5000);
  } finally {
    closeDatabase(database);
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("foundation migration creates metadata and settings and is idempotent", () => {
  const database = openDatabase(":memory:");
  try {
    const first = runMigrations(database, [MIGRATIONS[0]], fixedClock);
    assert.deepEqual(first, {
      fromVersion: 0,
      toVersion: 1,
      applied: [{ version: 1, name: "foundation" }],
    });
    assert.deepEqual(listTables(database), ["app_meta", "schema_migrations", "settings"]);
    assert.equal(getCurrentSchemaVersion(database), 1);
    assert.equal(
      (
        database.prepare("SELECT value FROM app_meta WHERE key = 'schema_version'").get() as {
          value: string;
        }
      ).value,
      "1",
    );

    const second = runMigrations(database, [MIGRATIONS[0]], fixedClock);
    assert.deepEqual(second, { fromVersion: 1, toVersion: 1, applied: [] });
  } finally {
    closeDatabase(database);
  }
});

test("upgrade migration preserves existing data and adds the new column", () => {
  const tempDir = makeTempDir();
  const databasePath = path.join(tempDir, "7aseb.db");
  try {
    let database = openDatabase(databasePath);
    runMigrations(database, [baseMigrationV1], fixedClock);
    database.prepare("INSERT INTO items (name) VALUES (?)").run("Coffee");
    closeDatabase(database);

    database = openDatabase(databasePath);
    const upgrade = runMigrations(database, [baseMigrationV1, addNoteMigrationV2], fixedClock);
    assert.deepEqual(upgrade, {
      fromVersion: 1,
      toVersion: 2,
      applied: [{ version: 2, name: "add-note" }],
    });
    assert.deepEqual(database.prepare("SELECT name, note FROM items").get(), {
      name: "Coffee",
      note: "",
    });
    const columns = (
      database.prepare("PRAGMA table_info(items)").all() as Array<{ name: string }>
    ).map((column) => column.name);
    assert.ok(columns.includes("note"));
    assert.equal(
      (
        database.prepare("SELECT value FROM app_meta WHERE key = 'schema_version'").get() as {
          value: string;
        }
      ).value,
      "2",
    );
    closeDatabase(database);

    database = openDatabase(databasePath);
    assert.deepEqual(runMigrations(database, [baseMigrationV1, addNoteMigrationV2]), {
      fromVersion: 2,
      toVersion: 2,
      applied: [],
    });
    assert.equal(
      (database.prepare("SELECT COUNT(*) AS count FROM items").get() as { count: number }).count,
      1,
    );
    closeDatabase(database);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("runMigrations fails closed for newer databases and invalid registries", () => {
  const database = openDatabase(":memory:");
  try {
    runMigrations(database, [baseMigrationV1, addNoteMigrationV2], fixedClock);
    assert.throws(
      () => runMigrations(database, [baseMigrationV1]),
      (error: unknown) => {
        assert.ok(error instanceof DatabaseVersionError);
        assert.equal(error.currentVersion, 2);
        assert.equal(error.supportedVersion, 1);
        return true;
      },
    );
    assert.throws(
      () => runMigrations(database, [baseMigrationV1, { ...baseMigrationV1 }]),
      MigrationRegistryError,
    );
  } finally {
    closeDatabase(database);
  }
});

test("openApplicationDatabase creates a fresh database without a pre-migration backup", async () => {
  const tempDir = makeTempDir();
  const dataDir = path.join(tempDir, "data");
  const application = await openApplicationDatabase({
    dataDir,
    now: fixedClock,
    logger: silentLogger,
  });
  try {
    assert.equal(application.paths.databasePath, path.join(dataDir, "7aseb.db"));
    assert.equal(application.paths.backupDir, path.join(dataDir, "backups"));
    assert.equal(fs.existsSync(application.paths.databasePath), true);
    assert.equal(application.preMigrationBackup, null);
    assert.deepEqual(application.migration, {
      fromVersion: 0,
      toVersion: 9,
      applied: [
        { version: 1, name: "foundation" },
        { version: 2, name: "auth-audit" },
        { version: 3, name: "catalog" },
        { version: 4, name: "orders" },
        { version: 5, name: "payments" },
        { version: 6, name: "tables-kitchen" },
        { version: 7, name: "customers" },
        { version: 8, name: "reports" },
        { version: 9, name: "inventory" },
      ],
    });
    for (const table of [
      "users",
      "sessions",
      "audit_log",
      "categories",
      "products",
      "orders",
      "payment_methods",
      "order_payments",
      "order_refunds",
      "floors",
      "dining_tables",
      "customers",
      "coupons",
      "customer_loyalty_entries",
      "suppliers",
      "inventory_items",
      "inventory_movements",
      "product_recipe_items",
    ]) {
      assert.ok(listTables(application.db).includes(table), table);
    }
  } finally {
    application.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("openApplicationDatabase upgrades a Phase 2 database to current tables with a backup", async () => {
  const tempDir = makeTempDir();
  const dataDir = path.join(tempDir, "data");
  try {
    const phase2 = await openApplicationDatabase({
      dataDir,
      migrations: [MIGRATIONS[0]],
      now: fixedClock,
      logger: silentLogger,
    });
    phase2.db
      .prepare("INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)")
      .run(
        "app.settings",
        JSON.stringify({ storeName: "Existing Store" }),
        fixedClock().toISOString(),
      );
    phase2.close();

    const upgraded = await openApplicationDatabase({
      dataDir,
      now: fixedClock,
      logger: silentLogger,
    });
    try {
      assert.equal(upgraded.migration.fromVersion, 1);
      assert.equal(upgraded.migration.toVersion, 9);
      assert.deepEqual(upgraded.migration.applied, [
        { version: 2, name: "auth-audit" },
        { version: 3, name: "catalog" },
        { version: 4, name: "orders" },
        { version: 5, name: "payments" },
        { version: 6, name: "tables-kitchen" },
        { version: 7, name: "customers" },
        { version: 8, name: "reports" },
        { version: 9, name: "inventory" },
      ]);
      assert.notEqual(upgraded.preMigrationBackup, null);
      assert.equal(inspectBackupFile(upgraded.preMigrationBackup?.path ?? "").schemaVersion, 1);
      assert.ok(listTables(upgraded.db).includes("users"));
      assert.ok(listTables(upgraded.db).includes("products"));
      assert.ok(listTables(upgraded.db).includes("orders"));
      assert.ok(listTables(upgraded.db).includes("payment_methods"));
      assert.ok(listTables(upgraded.db).includes("floors"));
      assert.ok(listTables(upgraded.db).includes("dining_tables"));
      assert.ok(listTables(upgraded.db).includes("customers"));
      assert.equal(
        (
          upgraded.db.prepare("SELECT value FROM settings WHERE key = 'app.settings'").get() as {
            value: string;
          }
        ).value,
        JSON.stringify({ storeName: "Existing Store" }),
      );
    } finally {
      upgraded.close();
    }
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("openApplicationDatabase backs up an existing database before upgrading it", async () => {
  const tempDir = makeTempDir();
  const dataDir = path.join(tempDir, "data");
  try {
    const first = await openApplicationDatabase({
      dataDir,
      migrations: [baseMigrationV1],
      now: fixedClock,
      logger: silentLogger,
    });
    first.db.prepare("INSERT INTO items (name) VALUES (?)").run("Tea");
    first.close();

    const upgraded = await openApplicationDatabase({
      dataDir,
      migrations: [baseMigrationV1, addNoteMigrationV2],
      now: fixedClock,
      logger: silentLogger,
    });
    try {
      assert.notEqual(upgraded.preMigrationBackup, null);
      assert.match(upgraded.preMigrationBackup?.fileName ?? "", /^pre-migration-/);
      const inspection = inspectBackupFile(upgraded.preMigrationBackup?.path ?? "");
      assert.equal(inspection.schemaVersion, 1);
      assert.equal(upgraded.migration.fromVersion, 1);
      assert.equal(upgraded.migration.toVersion, 2);
      assert.deepEqual(upgraded.db.prepare("SELECT name, note FROM items").get(), {
        name: "Tea",
        note: "",
      });
    } finally {
      upgraded.close();
    }
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
