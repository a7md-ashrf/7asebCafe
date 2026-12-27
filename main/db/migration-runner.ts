import type { SqliteDatabase } from "./connection";

export interface Migration {
  version: number;
  name: string;
  up(database: SqliteDatabase): void;
}

export interface AppliedMigration {
  version: number;
  name: string;
}

export interface MigrationResult {
  fromVersion: number;
  toVersion: number;
  applied: AppliedMigration[];
}

export class DatabaseVersionError extends Error {
  readonly code = "database_version_unsupported" as const;
  readonly currentVersion: number;
  readonly supportedVersion: number;

  constructor(currentVersion: number, supportedVersion: number) {
    super(
      `Database schema version ${currentVersion} is newer than supported version ${supportedVersion}`,
    );
    this.name = "DatabaseVersionError";
    this.currentVersion = currentVersion;
    this.supportedVersion = supportedVersion;
  }
}

export class MigrationRegistryError extends Error {
  readonly code = "migration_registry_invalid" as const;

  constructor(message: string) {
    super(message);
    this.name = "MigrationRegistryError";
  }
}

function validateRegistry(migrations: readonly Migration[]): void {
  let previousVersion = 0;

  for (const migration of migrations) {
    if (!Number.isInteger(migration.version) || migration.version <= previousVersion) {
      throw new MigrationRegistryError(
        "Migrations must have positive, strictly increasing integer versions",
      );
    }
    if (migration.name.trim().length === 0) {
      throw new MigrationRegistryError(`Migration ${migration.version} must have a non-empty name`);
    }
    previousVersion = migration.version;
  }
}

export function getLatestSchemaVersion(migrations: readonly Migration[]): number {
  validateRegistry(migrations);
  return migrations.at(-1)?.version ?? 0;
}

function ensureMigrationsTable(database: SqliteDatabase): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    )
  `);
}

export function getCurrentSchemaVersion(database: SqliteDatabase): number {
  const table = database
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'")
    .get() as { name: string } | undefined;
  if (!table) return 0;

  const row = database
    .prepare("SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations")
    .get() as { version: number };
  return row.version;
}

function syncMetaSchemaVersion(database: SqliteDatabase, version: number): void {
  const hasAppMeta = database
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'app_meta'")
    .get() as { name: string } | undefined;
  if (!hasAppMeta) return;

  database
    .prepare(
      `INSERT INTO app_meta (key, value) VALUES ('schema_version', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    )
    .run(String(version));
}

export function runMigrations(
  database: SqliteDatabase,
  migrations: readonly Migration[],
  now: () => Date = () => new Date(),
): MigrationResult {
  validateRegistry(migrations);
  ensureMigrationsTable(database);

  const supportedVersion = getLatestSchemaVersion(migrations);
  const fromVersion = getCurrentSchemaVersion(database);

  if (fromVersion > supportedVersion) {
    throw new DatabaseVersionError(fromVersion, supportedVersion);
  }

  const pending = migrations.filter((migration) => migration.version > fromVersion);
  const applied: AppliedMigration[] = [];
  let toVersion = fromVersion;

  for (const migration of pending) {
    const applyMigration = database.transaction(() => {
      migration.up(database);
      database
        .prepare("INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)")
        .run(migration.version, migration.name, now().toISOString());
    });

    applyMigration();
    toVersion = migration.version;
    applied.push({ version: migration.version, name: migration.name });
  }

  syncMetaSchemaVersion(database, toVersion);
  return { fromVersion, toVersion, applied };
}
