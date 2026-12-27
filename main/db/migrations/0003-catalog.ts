import type { Migration } from "../migration-runner";

export const migration0003Catalog: Migration = {
  version: 3,
  name: "catalog",
  up(database) {
    database.exec(`
      CREATE TABLE categories (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL UNIQUE COLLATE NOCASE,
        sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
        active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE products (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        sku TEXT,
        category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
        price_minor INTEGER NOT NULL CHECK (price_minor >= 0),
        sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
        active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
        image_path TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX idx_products_category_id ON products(category_id);
      CREATE INDEX idx_products_sort_order ON products(sort_order, name COLLATE NOCASE);

      CREATE TABLE product_variants (
        id TEXT PRIMARY KEY NOT NULL,
        product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        price_minor INTEGER NOT NULL CHECK (price_minor >= 0),
        sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
        active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX idx_product_variants_product_id ON product_variants(product_id);

      CREATE TABLE addon_groups (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL UNIQUE COLLATE NOCASE,
        description TEXT NOT NULL DEFAULT '',
        required INTEGER NOT NULL DEFAULT 0 CHECK (required IN (0, 1)),
        min_selections INTEGER NOT NULL DEFAULT 0 CHECK (min_selections >= 0),
        max_selections INTEGER CHECK (max_selections IS NULL OR max_selections >= 0),
        sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
        active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE addons (
        id TEXT PRIMARY KEY NOT NULL,
        group_id TEXT NOT NULL REFERENCES addon_groups(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        price_minor INTEGER NOT NULL DEFAULT 0 CHECK (price_minor >= 0),
        sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
        active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX idx_addons_group_id ON addons(group_id);

      CREATE TABLE product_addon_groups (
        product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        group_id TEXT NOT NULL REFERENCES addon_groups(id) ON DELETE CASCADE,
        sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
        PRIMARY KEY (product_id, group_id)
      );

      CREATE INDEX idx_product_addon_groups_group_id ON product_addon_groups(group_id);
    `);
  },
};
