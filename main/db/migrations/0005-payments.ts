import type { Migration } from "../migration-runner";

const DEFAULT_CASH_METHOD_ID = "5eed0000-0000-4000-8000-000000000001";
const DEFAULT_CARD_METHOD_ID = "5eed0000-0000-4000-8000-000000000002";

export const migration0005Payments: Migration = {
  version: 5,
  name: "payments",
  up(database) {
    database.exec(`
      CREATE TABLE payment_methods (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL UNIQUE COLLATE NOCASE,
        kind TEXT NOT NULL CHECK (kind IN ('cash', 'card', 'custom')),
        active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
        sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE order_payments (
        id TEXT PRIMARY KEY NOT NULL,
        order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        method_id TEXT REFERENCES payment_methods(id) ON DELETE SET NULL,
        method_name TEXT NOT NULL,
        method_kind TEXT NOT NULL CHECK (method_kind IN ('cash', 'card', 'custom')),
        amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
        tendered_minor INTEGER NOT NULL CHECK (tendered_minor >= amount_minor),
        change_minor INTEGER NOT NULL CHECK (change_minor >= 0),
        reference TEXT NOT NULL DEFAULT '',
        created_by_user_id TEXT,
        created_at TEXT NOT NULL,
        CHECK (tendered_minor = amount_minor + change_minor)
      );

      CREATE INDEX idx_order_payments_order_id ON order_payments(order_id);

      CREATE TABLE order_refunds (
        id TEXT PRIMARY KEY NOT NULL,
        order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        method_id TEXT REFERENCES payment_methods(id) ON DELETE SET NULL,
        method_name TEXT NOT NULL,
        method_kind TEXT NOT NULL CHECK (method_kind IN ('cash', 'card', 'custom')),
        amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
        reason TEXT NOT NULL DEFAULT '',
        created_by_user_id TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX idx_order_refunds_order_id ON order_refunds(order_id);

      INSERT INTO payment_methods (
        id, name, kind, active, sort_order, created_at, updated_at
      ) VALUES (
        '${DEFAULT_CASH_METHOD_ID}', 'Cash', 'cash', 1, 0,
        strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      ), (
        '${DEFAULT_CARD_METHOD_ID}', 'Card', 'card', 1, 1,
        strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      );
    `);
  },
};
