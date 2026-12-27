import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { ensureDirectory, type SqliteDatabase } from "./connection";

export type BackupValidationReason =
  | "not_found"
  | "empty"
  | "unreadable"
  | "invalid_sqlite"
  | "integrity_failed"
  | "not_sevenaseb_backup";

export class BackupValidationError extends Error {
  readonly code = "invalid_backup" as const;
  readonly reason: BackupValidationReason;

  constructor(reason: BackupValidationReason, message: string) {
    super(message);
    this.name = "BackupValidationError";
    this.reason = reason;
  }
}

export interface BackupFileInfo {
  path: string;
  fileName: string;
  createdAt: string;
  sizeBytes: number;
}

export interface BackupInspection {
  backupPath: string;
  fileName: string;
  sizeBytes: number;
  integrity: "ok";
  schemaVersion: number;
  tables: string[];
}

export interface RestoreResult {
  restoredFrom: string;
  schemaVersion: number;
  recoveryCopyPath: string | null;
}

export interface BackupOptions {
  prefix?: string;
  now?: () => Date;
}

export interface RestoreOptions {
  databasePath: string;
  backupPath: string;
  recoveryDir: string;
  now?: () => Date;
}

function formatTimestamp(date: Date): string {
  return date.toISOString().replace(/[:.]/g, "-");
}

function normalizePrefix(prefix: string): string {
  if (!/^[a-z0-9][a-z0-9-]{0,40}$/i.test(prefix)) {
    throw new Error("Backup prefix must contain only letters, digits, and hyphens");
  }
  return prefix;
}

function uniqueDestination(directory: string, fileName: string): string {
  const parsed = path.parse(fileName);
  let candidate = path.join(directory, fileName);
  let counter = 1;

  while (fs.existsSync(candidate)) {
    candidate = path.join(directory, `${parsed.name}-${counter}${parsed.ext}`);
    counter += 1;
  }
  return candidate;
}

export async function createDatabaseBackup(
  database: SqliteDatabase,
  backupDir: string,
  options: BackupOptions = {},
): Promise<BackupFileInfo> {
  ensureDirectory(backupDir);

  const now = options.now?.() ?? new Date();
  const prefix = normalizePrefix(options.prefix ?? "7aseb");
  const fileName = `${prefix}-${formatTimestamp(now)}.db`;
  const destination = uniqueDestination(path.resolve(backupDir), fileName);

  try {
    await database.backup(destination);
  } catch (error) {
    fs.rmSync(destination, { force: true });
    throw error;
  }

  const stat = fs.statSync(destination);
  if (!stat.isFile() || stat.size === 0) {
    fs.rmSync(destination, { force: true });
    throw new Error("Backup did not produce a non-empty database file");
  }

  return {
    path: destination,
    fileName: path.basename(destination),
    createdAt: now.toISOString(),
    sizeBytes: stat.size,
  };
}

function statBackupFile(filePath: string): fs.Stats {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new BackupValidationError("not_found", "Backup file does not exist");
    }
    throw new BackupValidationError("unreadable", "Backup file cannot be read");
  }

  if (!stat.isFile()) {
    throw new BackupValidationError("unreadable", "Backup path is not a file");
  }
  if (stat.size === 0) {
    throw new BackupValidationError("empty", "Backup file is empty");
  }
  return stat;
}

function assertBackupIntegrity(database: SqliteDatabase): void {
  const integrityRows = database.pragma("integrity_check") as Array<Record<string, unknown>>;
  const result = integrityRows.length === 1 ? Object.values(integrityRows[0])[0] : null;
  if (result !== "ok") {
    throw new BackupValidationError("integrity_failed", "Backup failed SQLite integrity check");
  }
}

function readTableNames(database: SqliteDatabase): string[] {
  const rows = database
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .all() as Array<{ name: string }>;
  return rows.map((row) => row.name);
}

function readBackupSchemaVersion(database: SqliteDatabase, tables: string[]): number {
  if (
    !tables.includes("schema_migrations") ||
    !tables.includes("settings") ||
    !tables.includes("app_meta")
  ) {
    throw new BackupValidationError("not_sevenaseb_backup", "File is not a 7aseb database backup");
  }

  const row = database
    .prepare("SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations")
    .get() as { version: number };
  if (!Number.isInteger(row.version) || row.version < 1) {
    throw new BackupValidationError("not_sevenaseb_backup", "Backup has no applied schema version");
  }
  return row.version;
}

function inspectOpenDatabase(
  database: SqliteDatabase,
  backupPath: string,
  stat: fs.Stats,
): BackupInspection {
  try {
    assertBackupIntegrity(database);
    const tables = readTableNames(database);
    const schemaVersion = readBackupSchemaVersion(database, tables);
    return {
      backupPath,
      fileName: path.basename(backupPath),
      sizeBytes: stat.size,
      integrity: "ok",
      schemaVersion,
      tables,
    };
  } catch (error) {
    if (error instanceof BackupValidationError) throw error;
    throw new BackupValidationError(
      "invalid_sqlite",
      error instanceof Error ? error.message : "Backup is not a readable SQLite database",
    );
  }
}

export function inspectBackupFile(backupPath: string): BackupInspection {
  const resolvedPath = path.resolve(backupPath);
  const stat = statBackupFile(resolvedPath);

  let backupDatabase: SqliteDatabase;
  try {
    backupDatabase = new Database(resolvedPath, { readonly: true, fileMustExist: true });
  } catch {
    throw new BackupValidationError("unreadable", "Backup file cannot be opened as SQLite");
  }

  try {
    return inspectOpenDatabase(backupDatabase, resolvedPath, stat);
  } finally {
    if (backupDatabase.open) backupDatabase.close();
  }
}

async function createRecoveryCopy(
  databasePath: string,
  recoveryDir: string,
  now: Date,
): Promise<string | null> {
  if (!fs.existsSync(databasePath) || fs.statSync(databasePath).size === 0) return null;

  const recoveryPath = uniqueDestination(
    path.resolve(recoveryDir),
    `pre-restore-${formatTimestamp(now)}.db`,
  );
  const liveDatabase = new Database(databasePath, { fileMustExist: true });
  try {
    await liveDatabase.backup(recoveryPath);
  } finally {
    if (liveDatabase.open) liveDatabase.close();
  }
  return recoveryPath;
}

function replaceDatabaseFile(backupPath: string, databasePath: string): void {
  const tempPath = `${databasePath}.restore-${process.pid}-${Date.now()}.tmp`;

  try {
    fs.copyFileSync(backupPath, tempPath);
    for (const suffix of ["-wal", "-shm"]) {
      fs.rmSync(`${databasePath}${suffix}`, { force: true });
    }
    fs.renameSync(tempPath, databasePath);
  } catch (error) {
    fs.rmSync(tempPath, { force: true });
    throw error;
  }
}

// Callers must close active application connections before restoring.
export async function restoreDatabaseFromBackup(options: RestoreOptions): Promise<RestoreResult> {
  const inspection = inspectBackupFile(options.backupPath);
  const databasePath = path.resolve(options.databasePath);
  ensureDirectory(path.dirname(databasePath));
  ensureDirectory(options.recoveryDir);

  const now = options.now?.() ?? new Date();
  const recoveryCopyPath = await createRecoveryCopy(databasePath, options.recoveryDir, now);
  replaceDatabaseFile(inspection.backupPath, databasePath);

  return {
    restoredFrom: inspection.backupPath,
    schemaVersion: inspection.schemaVersion,
    recoveryCopyPath,
  };
}
