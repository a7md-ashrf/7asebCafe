import type { Migration } from "../migration-runner";

export const migration0007Customers: Migration = {
  version: 7,
  name: "customers",
  up(database) {
    database.exec(`
      CREATE TABLE customers (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        phone TEXT NOT NULL UNIQUE COLLATE NOCASE,
        email TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
        loyalty_points INTEGER NOT NULL DEFAULT 0 CHECK (loyalty_points >= 0),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX idx_customers_name ON customers(name COLLATE NOCASE);

      CREATE TABLE coupons (
        id TEXT PRIMARY KEY NOT NULL,
        code TEXT NOT NULL UNIQUE COLLATE NOCASE,
        discount_type TEXT NOT NULL CHECK (discount_type IN ('fixed', 'percent')),
        discount_value INTEGER NOT NULL CHECK (discount_value > 0),
        min_subtotal_minor INTEGER NOT NULL DEFAULT 0 CHECK (min_subtotal_minor >= 0),
        max_uses INTEGER CHECK (max_uses IS NULL OR max_uses > 0),
        active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK (
          (discount_type = 'fixed' AND discount_value <= 1000000000) OR
          (discount_type = 'percent' AND discount_value <= 10000)
        )
      );

      ALTER TABLE orders
        ADD COLUMN customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL;
      ALTER TABLE orders
        ADD COLUMN coupon_id TEXT REFERENCES coupons(id) ON DELETE SET NULL;
      ALTER TABLE orders ADD COLUMN coupon_code TEXT;
      ALTER TABLE orders
        ADD COLUMN loyalty_points_awarded INTEGER NOT NULL DEFAULT 0
        CHECK (loyalty_points_awarded >= 0);

      CREATE INDEX idx_orders_customer_id ON orders(customer_id);
      CREATE INDEX idx_orders_coupon_id ON orders(coupon_id);

      CREATE TABLE customer_loyalty_entries (
        id TEXT PRIMARY KEY NOT NULL,
        customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
        order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
        points INTEGER NOT NULL CHECK (points <> 0),
        reason TEXT NOT NULL,
        created_by_user_id TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX idx_customer_loyalty_entries_customer_id
        ON customer_loyalty_entries(customer_id, created_at DESC);
    `);
  },
};
