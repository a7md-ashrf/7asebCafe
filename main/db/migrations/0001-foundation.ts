import type { Migration } from "../migration-runner";

export const migration0001Foundation: Migration = {
  version: 1,
  name: "foundation",
  up(database) {
    database.exec(`
      CREATE TABLE app_meta (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );

      CREATE TABLE settings (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  },
};
