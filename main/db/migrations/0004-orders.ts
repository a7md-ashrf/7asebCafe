import type { Migration } from "../migration-runner";

export const migration0004Orders: Migration = {
  version: 4,
  name: "orders",
  up(database) {
    database.exec(`
      CREATE TABLE orders (
        id TEXT PRIMARY KEY NOT NULL,
        order_number INTEGER NOT NULL UNIQUE CHECK (order_number > 0),
        order_type TEXT NOT NULL CHECK (order_type IN ('dine_in', 'takeaway', 'delivery')),
        status TEXT NOT NULL CHECK (status IN ('open', 'held', 'completed', 'cancelled')),
        notes TEXT NOT NULL DEFAULT '',
        discount_type TEXT CHECK (discount_type IS NULL OR discount_type IN ('fixed', 'percent')),
        discount_value INTEGER NOT NULL DEFAULT 0 CHECK (discount_value >= 0),
        subtotal_minor INTEGER NOT NULL DEFAULT 0 CHECK (subtotal_minor >= 0),
        discount_minor INTEGER NOT NULL DEFAULT 0 CHECK (discount_minor >= 0),
        charges_total_minor INTEGER NOT NULL DEFAULT 0 CHECK (charges_total_minor >= 0),
        tax_enabled INTEGER NOT NULL DEFAULT 0 CHECK (tax_enabled IN (0, 1)),
        tax_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK (tax_rate_bps BETWEEN 0 AND 10000),
        tax_minor INTEGER NOT NULL DEFAULT 0 CHECK (tax_minor >= 0),
        total_minor INTEGER NOT NULL DEFAULT 0 CHECK (total_minor >= 0),
        created_by_user_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        held_at TEXT,
        cancelled_at TEXT,
        completed_at TEXT,
        CHECK (
          (discount_type IS NULL AND discount_value = 0) OR
          (discount_type IS NOT NULL)
        )
      );

      CREATE INDEX idx_orders_status ON orders(status);
      CREATE INDEX idx_orders_order_type ON orders(order_type);

      CREATE TABLE order_items (
        id TEXT PRIMARY KEY NOT NULL,
        order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
        product_name TEXT NOT NULL,
        variant_id TEXT REFERENCES product_variants(id) ON DELETE SET NULL,
        variant_name TEXT,
        unit_price_minor INTEGER NOT NULL CHECK (unit_price_minor >= 0),
        quantity INTEGER NOT NULL CHECK (quantity > 0),
        notes TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX idx_order_items_order_id ON order_items(order_id);

      CREATE TABLE order_item_addons (
        id TEXT PRIMARY KEY NOT NULL,
        order_item_id TEXT NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
        addon_id TEXT REFERENCES addons(id) ON DELETE SET NULL,
        addon_name TEXT NOT NULL,
        price_minor INTEGER NOT NULL CHECK (price_minor >= 0),
        quantity INTEGER NOT NULL CHECK (quantity > 0),
        sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX idx_order_item_addons_item_id ON order_item_addons(order_item_id);

      CREATE TABLE order_charges (
        id TEXT PRIMARY KEY NOT NULL,
        order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        charge_type TEXT NOT NULL CHECK (charge_type IN ('fixed', 'percent')),
        charge_value INTEGER NOT NULL CHECK (charge_value >= 0),
        taxable INTEGER NOT NULL DEFAULT 1 CHECK (taxable IN (0, 1)),
        sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX idx_order_charges_order_id ON order_charges(order_id);

      CREATE TABLE order_status_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        from_status TEXT CHECK (
          from_status IS NULL OR from_status IN ('open', 'held', 'completed', 'cancelled')
        ),
        to_status TEXT NOT NULL CHECK (to_status IN ('open', 'held', 'completed', 'cancelled')),
        changed_by_user_id TEXT,
        note TEXT,
        changed_at TEXT NOT NULL
      );

      CREATE INDEX idx_order_status_history_order_id ON order_status_history(order_id, id);
    `);
  },
};
