import type { Migration } from "../migration-runner";

export const migration0008Reports: Migration = {
  version: 8,
  name: "reports",
  up(database) {
    database.exec(`
      CREATE INDEX idx_orders_completed_at
        ON orders(completed_at)
        WHERE status = 'completed';
      CREATE INDEX idx_order_payments_created_at ON order_payments(created_at);
      CREATE INDEX idx_order_refunds_created_at ON order_refunds(created_at);
    `);
  },
};
