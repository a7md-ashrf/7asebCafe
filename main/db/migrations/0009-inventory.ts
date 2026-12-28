import type { Migration } from "../migration-runner";

export const migration0009Inventory: Migration = {
  version: 9,
  name: "inventory",
  up(database) {
    database.exec(`
      CREATE TABLE suppliers (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL UNIQUE COLLATE NOCASE,
        contact_name TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE inventory_items (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL UNIQUE COLLATE NOCASE,
        unit TEXT NOT NULL,
        supplier_id TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
        stock_milli INTEGER NOT NULL DEFAULT 0,
        reorder_level_milli INTEGER NOT NULL DEFAULT 0 CHECK (reorder_level_milli >= 0),
        active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX idx_inventory_items_supplier_id ON inventory_items(supplier_id);

      CREATE TABLE inventory_movements (
        id TEXT PRIMARY KEY NOT NULL,
        item_id TEXT NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
        movement_type TEXT NOT NULL CHECK (
          movement_type IN ('opening', 'purchase', 'adjustment', 'waste', 'usage')
        ),
        quantity_delta_milli INTEGER NOT NULL CHECK (quantity_delta_milli <> 0),
        note TEXT NOT NULL DEFAULT '',
        order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
        created_by_user_id TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX idx_inventory_movements_item_id
        ON inventory_movements(item_id, created_at DESC);
      CREATE INDEX idx_inventory_movements_created_at
        ON inventory_movements(created_at DESC);

      CREATE TABLE product_recipe_items (
        id TEXT PRIMARY KEY NOT NULL,
        product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        inventory_item_id TEXT NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
        quantity_milli INTEGER NOT NULL CHECK (quantity_milli > 0),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (product_id, inventory_item_id)
      );

      CREATE INDEX idx_product_recipe_items_product_id
        ON product_recipe_items(product_id);
      CREATE INDEX idx_product_recipe_items_inventory_item_id
        ON product_recipe_items(inventory_item_id);
    `);
  },
};
