import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  BackupValidationError,
  closeDatabase,
  createDatabaseBackup,
  inspectBackupFile,
  openApplicationDatabase,
  openDatabase,
  restoreDatabaseFromBackup,
} from "../main/db";
import { createLogger } from "../main/logging/logger";
import { getAppSettings, updateAppSettings } from "../main/services/settings-service";

const fixedClock = () => new Date("2026-01-02T03:04:05.000Z");
const restoreClock = () => new Date("2026-02-03T04:05:06.000Z");
const silentLogger = createLogger("test", () => {});

function makeTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "sevenaseb-backup-"));
}

test("createDatabaseBackup writes unique, inspectable backup files", async () => {
  const tempDir = makeTempDir();
  const application = await openApplicationDatabase({
    dataDir: path.join(tempDir, "data"),
    logger: silentLogger,
  });

  try {
    updateAppSettings(application.db, {
      storeName: "Original Café",
      currency: "egp",
      locale: "en",
    });

    const first = await createDatabaseBackup(application.db, application.paths.backupDir, {
      now: fixedClock,
    });
    const second = await createDatabaseBackup(application.db, application.paths.backupDir, {
      now: fixedClock,
    });

    assert.equal(first.fileName, "7aseb-2026-01-02T03-04-05-000Z.db");
    assert.notEqual(second.path, first.path);
    assert.match(second.fileName, /-1\.db$/);
    assert.equal(fs.existsSync(first.path), true);
    assert.ok(first.sizeBytes > 0);

    const inspection = inspectBackupFile(first.path);
    assert.equal(inspection.integrity, "ok");
    assert.equal(inspection.schemaVersion, 9);
    assert.ok(inspection.tables.includes("settings"));
    assert.ok(inspection.tables.includes("app_meta"));
    assert.ok(inspection.tables.includes("schema_migrations"));
  } finally {
    application.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("restoreDatabaseFromBackup restores data and keeps a pre-restore recovery copy", async () => {
  const tempDir = makeTempDir();
  const dataDir = path.join(tempDir, "data");
  let application = await openApplicationDatabase({ dataDir, logger: silentLogger });

  let backupPath: string;
  let databasePath: string;
  let recoveryCopyPath: string | null = null;

  try {
    updateAppSettings(application.db, {
      storeName: "Original Café",
      locale: "en",
      setupCompleted: true,
    });
    databasePath = application.paths.databasePath;
    const backup = await createDatabaseBackup(application.db, application.paths.backupDir, {
      now: fixedClock,
    });
    backupPath = backup.path;

    updateAppSettings(application.db, { storeName: "Changed Café", setupCompleted: false });
    application.close();

    const restoreResult = await restoreDatabaseFromBackup({
      databasePath,
      backupPath,
      recoveryDir: application.paths.backupDir,
      now: restoreClock,
    });
    recoveryCopyPath = restoreResult.recoveryCopyPath;

    assert.equal(restoreResult.schemaVersion, 9);
    assert.equal(restoreResult.restoredFrom, backupPath);
    assert.ok(recoveryCopyPath);
    assert.match(path.basename(recoveryCopyPath), /^pre-restore-/);
    assert.equal(fs.existsSync(recoveryCopyPath), true);

    application = await openApplicationDatabase({ dataDir, logger: silentLogger });
    assert.deepEqual(getAppSettings(application.db), {
      storeName: "Original Café",
      locale: "en",
      currency: "EGP",
      country: "EG",
      timezone: "Africa/Cairo",
      taxEnabled: false,
      taxRate: 0,
      setupCompleted: true,
    });

    const recoveryDatabase = openDatabase(recoveryCopyPath);
    try {
      assert.equal(getAppSettings(recoveryDatabase).storeName, "Changed Café");
    } finally {
      closeDatabase(recoveryDatabase);
    }
  } finally {
    application.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("inspectBackupFile classifies missing, empty, non-SQLite, and foreign databases", () => {
  const tempDir = makeTempDir();

  try {
    assert.throws(
      () => inspectBackupFile(path.join(tempDir, "missing.db")),
      (error: unknown) => {
        assert.ok(error instanceof BackupValidationError);
        assert.equal(error.reason, "not_found");
        return true;
      },
    );

    const emptyPath = path.join(tempDir, "empty.db");
    fs.writeFileSync(emptyPath, "");
    assert.throws(
      () => inspectBackupFile(emptyPath),
      (error: unknown) => error instanceof BackupValidationError && error.reason === "empty",
    );

    const textPath = path.join(tempDir, "not-sqlite.db");
    fs.writeFileSync(textPath, "this is not a database");
    assert.throws(
      () => inspectBackupFile(textPath),
      (error: unknown) => error instanceof BackupValidationError,
    );

    const foreignPath = path.join(tempDir, "foreign.db");
    const foreignDatabase = openDatabase(foreignPath);
    foreignDatabase.exec("CREATE TABLE unrelated (id INTEGER PRIMARY KEY)");
    closeDatabase(foreignDatabase);
    assert.throws(
      () => inspectBackupFile(foreignPath),
      (error: unknown) =>
        error instanceof BackupValidationError && error.reason === "not_sevenaseb_backup",
    );
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("restoreDatabaseFromBackup rejects invalid backups before touching live data", async () => {
  const tempDir = makeTempDir();
  const dataDir = path.join(tempDir, "data");
  const application = await openApplicationDatabase({ dataDir, logger: silentLogger });

  try {
    updateAppSettings(application.db, { storeName: "Live Café" });
    const invalidBackupPath = path.join(tempDir, "invalid.db");
    fs.writeFileSync(invalidBackupPath, "not a database");

    await assert.rejects(
      restoreDatabaseFromBackup({
        databasePath: application.paths.databasePath,
        backupPath: invalidBackupPath,
        recoveryDir: application.paths.backupDir,
        now: restoreClock,
      }),
      BackupValidationError,
    );

    assert.equal(getAppSettings(application.db).storeName, "Live Café");
    const recoveryFiles = fs
      .readdirSync(application.paths.backupDir)
      .filter((fileName) => fileName.startsWith("pre-restore-"));
    assert.deepEqual(recoveryFiles, []);
  } finally {
    application.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
