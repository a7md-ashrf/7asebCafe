import type { Migration } from "../migration-runner";

export const migration0006TablesKitchen: Migration = {
  version: 6,
  name: "tables-kitchen",
  up(database) {
    database.exec(`
      CREATE TABLE floors (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL UNIQUE COLLATE NOCASE,
        sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE dining_tables (
        id TEXT PRIMARY KEY NOT NULL,
        floor_id TEXT NOT NULL REFERENCES floors(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        seats INTEGER NOT NULL DEFAULT 4 CHECK (seats BETWEEN 0 AND 99),
        sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
        active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE UNIQUE INDEX idx_dining_tables_floor_name
        ON dining_tables(floor_id, name COLLATE NOCASE);
      CREATE INDEX idx_dining_tables_floor_id ON dining_tables(floor_id);

      ALTER TABLE orders
        ADD COLUMN table_id TEXT REFERENCES dining_tables(id) ON DELETE SET NULL;
      CREATE INDEX idx_orders_table_id ON orders(table_id);
      CREATE UNIQUE INDEX idx_orders_active_table
        ON orders(table_id)
        WHERE table_id IS NOT NULL AND status IN ('open', 'held');

      ALTER TABLE order_items
        ADD COLUMN kitchen_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (kitchen_status IN ('pending', 'preparing', 'ready', 'served'));
      ALTER TABLE order_items ADD COLUMN kitchen_updated_at TEXT;
      CREATE INDEX idx_order_items_kitchen_status ON order_items(kitchen_status);

      UPDATE order_items
        SET kitchen_status = 'served'
        WHERE order_id IN (
          SELECT id FROM orders WHERE status IN ('completed', 'cancelled')
        );
    `);
  },
};
