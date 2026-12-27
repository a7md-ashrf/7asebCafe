import fs from "node:fs";
import type { Logger } from "../logging/logger";
import { createDatabaseBackup, type BackupFileInfo } from "./backup";
import { closeDatabase, ensureDirectory, openDatabase, type SqliteDatabase } from "./connection";
import { MIGRATIONS } from "./migrations";
import {
  getCurrentSchemaVersion,
  getLatestSchemaVersion,
  runMigrations,
  type Migration,
  type MigrationResult,
} from "./migration-runner";
import { resolveDataPaths, type DataPaths } from "./paths";

export interface OpenApplicationDatabaseOptions {
  dataDir: string;
  migrations?: readonly Migration[];
  now?: () => Date;
  logger?: Logger;
}

export interface ApplicationDatabase {
  db: SqliteDatabase;
  paths: DataPaths;
  migration: MigrationResult;
  preMigrationBackup: BackupFileInfo | null;
  close(): void;
}

export async function openApplicationDatabase(
  options: OpenApplicationDatabaseOptions,
): Promise<ApplicationDatabase> {
  const paths = resolveDataPaths(options.dataDir);
  const migrations = options.migrations ?? MIGRATIONS;

  ensureDirectory(paths.dataDir);
  ensureDirectory(paths.backupDir);
  ensureDirectory(paths.mediaDir);

  const existed = fs.existsSync(paths.databasePath) && fs.statSync(paths.databasePath).size > 0;
  const db = openDatabase(paths.databasePath);

  try {
    const fromVersion = getCurrentSchemaVersion(db);
    const latestVersion = getLatestSchemaVersion(migrations);
    let preMigrationBackup: BackupFileInfo | null = null;

    if (existed && fromVersion > 0 && fromVersion < latestVersion) {
      preMigrationBackup = await createDatabaseBackup(db, paths.backupDir, {
        prefix: "pre-migration",
        now: options.now,
      });
      options.logger?.info("Pre-migration backup created", {
        path: preMigrationBackup.path,
        fromVersion,
        latestVersion,
      });
    }

    const migration = runMigrations(db, migrations, options.now);
    if (migration.applied.length > 0) {
      options.logger?.info("Database migrations applied", {
        fromVersion: migration.fromVersion,
        toVersion: migration.toVersion,
        applied: migration.applied.map((item) => item.version),
      });
    }

    return {
      db,
      paths,
      migration,
      preMigrationBackup,
      close() {
        closeDatabase(db);
      },
    };
  } catch (error) {
    closeDatabase(db);
    throw error;
  }
}
