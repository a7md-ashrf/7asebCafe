import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { Express } from "express";
import request from "supertest";
import { MIGRATIONS, openDatabase, runMigrations } from "../main/db";
import { createPosApp } from "../main/server";
import { loginAs, setupAndLogin, TEST_JWT_SECRET } from "./helpers/auth-fixtures";
import { createStaticFixture, createTestDatabase } from "./helpers/fixtures";

interface KitchenContext {
  app: Express;
  ownerAuth: string;
  productId: string;
  cheeseAddonId: string;
  largeVariantId: string;
  cleanup(): void;
}

async function createKitchenContext(): Promise<KitchenContext> {
  const staticDir = createStaticFixture();
  const database = createTestDatabase();
  const app = createPosApp({
    staticDir,
    mediaDir: path.join(staticDir, "media"),
    database,
    jwtSecret: TEST_JWT_SECRET,
    version: "1.0.0",
  });
  const owner = await setupAndLogin(app);
  const ownerAuth = `Bearer ${owner.token}`;

  const group = await request(app)
    .post("/api/catalog/addon-groups")
    .set("Authorization", ownerAuth)
    .send({ name: "Extras", minSelections: 0, maxSelections: 2 });
  assert.equal(group.status, 201);
  const addon = await request(app)
    .post(`/api/catalog/addon-groups/${group.body.group.id}/addons`)
    .set("Authorization", ownerAuth)
    .send({ name: "Cheese", priceMinor: 200 });
  assert.equal(addon.status, 201);
  const product = await request(app)
    .post("/api/catalog/products")
    .set("Authorization", ownerAuth)
    .send({ name: "Burger", priceMinor: 1000 });
  assert.equal(product.status, 201);
  const variant = await request(app)
    .post(`/api/catalog/products/${product.body.product.id}/variants`)
    .set("Authorization", ownerAuth)
    .send({ name: "Large", priceMinor: 1500 });
  assert.equal(variant.status, 201);
  assert.equal(
    (
      await request(app)
        .put(`/api/catalog/products/${product.body.product.id}/addon-groups`)
        .set("Authorization", ownerAuth)
        .send({ addonGroupIds: [group.body.group.id] })
    ).status,
    200,
  );

  return {
    app,
    ownerAuth,
    productId: product.body.product.id as string,
    cheeseAddonId: addon.body.addon.id as string,
    largeVariantId: variant.body.variant.id as string,
    cleanup() {
      database.close();
      fs.rmSync(staticDir, { recursive: true, force: true });
    },
  };
}

async function createFloorTable(app: Express, auth: string): Promise<{ tableId: string }> {
  const floor = await request(app)
    .post("/api/tables/floors")
    .set("Authorization", auth)
    .send({ name: "Kitchen Test Floor" });
  assert.equal(floor.status, 201);
  const table = await request(app)
    .post("/api/tables/tables")
    .set("Authorization", auth)
    .send({ floorId: floor.body.floor.id, name: "T1", seats: 4 });
  assert.equal(table.status, 201);
  return { tableId: table.body.table.id as string };
}

async function createTestUser(
  app: Express,
  auth: string,
  username: string,
  role: "manager" | "cashier" | "server" | "chef",
): Promise<string> {
  const created = await request(app)
    .post("/api/users")
    .set("Authorization", auth)
    .send({ username, displayName: username, role, password: "StaffPass123" });
  assert.equal(created.status, 201);
  return `Bearer ${(await loginAs(app, username, "StaffPass123")).token}`;
}

test("kitchen tickets track open and paid orders through item status updates", async () => {
  const ctx = await createKitchenContext();
  try {
    const { app, ownerAuth, productId, cheeseAddonId, largeVariantId } = ctx;
    const { tableId } = await createFloorTable(app, ownerAuth);

    const order = await request(app)
      .post("/api/orders")
      .set("Authorization", ownerAuth)
      .send({ orderType: "dine_in", tableId, notes: "No onions" });
    assert.equal(order.status, 201);
    const orderId = order.body.order.id as string;

    assert.deepEqual(
      (await request(app).get("/api/kitchen/tickets").set("Authorization", ownerAuth)).body.tickets,
      [],
    );

    const firstItem = await request(app)
      .post(`/api/orders/${orderId}/items`)
      .set("Authorization", ownerAuth)
      .send({
        productId,
        variantId: largeVariantId,
        quantity: 1,
        notes: "well done",
        addons: [{ addonId: cheeseAddonId, quantity: 2 }],
      });
    assert.equal(firstItem.status, 201);
    const firstItemId = firstItem.body.order.items[0].id as string;
    assert.equal(firstItem.body.order.items[0].kitchenStatus, "pending");
    const secondItem = await request(app)
      .post(`/api/orders/${orderId}/items`)
      .set("Authorization", ownerAuth)
      .send({ productId, quantity: 2 });
    assert.equal(secondItem.status, 201);
    const secondItemId = secondItem.body.order.items[1].id as string;

    let tickets = await request(app).get("/api/kitchen/tickets").set("Authorization", ownerAuth);
    assert.equal(tickets.status, 200);
    assert.equal(tickets.body.tickets.length, 1);
    let ticket = tickets.body.tickets[0];
    assert.equal(ticket.orderId, orderId);
    assert.equal(ticket.orderNumber, 1);
    assert.equal(ticket.orderType, "dine_in");
    assert.equal(ticket.tableId, tableId);
    assert.equal(ticket.tableName, "T1");
    assert.equal(ticket.notes, "No onions");
    assert.equal(ticket.paid, false);
    assert.equal(typeof ticket.createdAt, "string");
    assert.equal(ticket.items.length, 2);
    assert.equal(ticket.items[0].id, firstItemId);
    assert.equal(ticket.items[0].productName, "Burger");
    assert.equal(ticket.items[0].variantName, "Large");
    assert.equal(ticket.items[0].quantity, 1);
    assert.equal(ticket.items[0].notes, "well done");
    assert.deepEqual(ticket.items[0].addons, [{ name: "Cheese", quantity: 2 }]);
    assert.equal(ticket.items[0].kitchenStatus, "pending");
    assert.equal(ticket.items[0].kitchenUpdatedAt, null);
    assert.equal(ticket.items[1].id, secondItemId);
    assert.equal(ticket.items[1].quantity, 2);
    assert.deepEqual(ticket.items[1].addons, []);

    assert.equal(
      (await request(app).post(`/api/orders/${orderId}/hold`).set("Authorization", ownerAuth))
        .status,
      200,
    );
    assert.deepEqual(
      (await request(app).get("/api/kitchen/tickets").set("Authorization", ownerAuth)).body.tickets,
      [],
    );
    const heldUpdate = await request(app)
      .patch(`/api/kitchen/tickets/${orderId}/items`)
      .set("Authorization", ownerAuth)
      .send({ itemIds: [firstItemId], kitchenStatus: "preparing" });
    assert.equal(heldUpdate.status, 409);
    assert.equal(heldUpdate.body.error.code, "order_not_in_kitchen");
    assert.equal(
      (await request(app).post(`/api/orders/${orderId}/resume`).set("Authorization", ownerAuth))
        .status,
      200,
    );

    const preparing = await request(app)
      .patch(`/api/kitchen/tickets/${orderId}/items`)
      .set("Authorization", ownerAuth)
      .send({ itemIds: [firstItemId], kitchenStatus: "preparing" });
    assert.equal(preparing.status, 200);
    ticket = preparing.body.ticket;
    assert.equal(ticket.items[0].kitchenStatus, "preparing");
    assert.equal(typeof ticket.items[0].kitchenUpdatedAt, "string");
    assert.equal(ticket.items[1].kitchenStatus, "pending");

    const ready = await request(app)
      .patch(`/api/kitchen/tickets/${orderId}/items`)
      .set("Authorization", ownerAuth)
      .send({ itemIds: [firstItemId, secondItemId], kitchenStatus: "ready" });
    assert.equal(ready.status, 200);
    assert.ok(
      ready.body.ticket.items.every(
        (item: { kitchenStatus: string }) => item.kitchenStatus === "ready",
      ),
    );

    const served = await request(app)
      .patch(`/api/kitchen/tickets/${orderId}/items`)
      .set("Authorization", ownerAuth)
      .send({ itemIds: [firstItemId, secondItemId], kitchenStatus: "served" });
    assert.equal(served.status, 200);
    assert.equal(served.body.ticket, null);
    assert.deepEqual(
      (await request(app).get("/api/kitchen/tickets").set("Authorization", ownerAuth)).body.tickets,
      [],
    );

    const thirdItem = await request(app)
      .post(`/api/orders/${orderId}/items`)
      .set("Authorization", ownerAuth)
      .send({ productId, quantity: 1 });
    assert.equal(thirdItem.status, 201);
    const thirdItemId = thirdItem.body.order.items[2].id as string;
    tickets = await request(app).get("/api/kitchen/tickets").set("Authorization", ownerAuth);
    assert.equal(tickets.body.tickets.length, 1);
    ticket = tickets.body.tickets[0];
    assert.deepEqual(
      ticket.items.map((item: { kitchenStatus: string }) => item.kitchenStatus),
      ["served", "served", "pending"],
    );

    const orderNow = await request(app)
      .get(`/api/orders/${orderId}`)
      .set("Authorization", ownerAuth);
    const totalMinor = orderNow.body.order.totalMinor as number;
    assert.equal(totalMinor, 4900);
    const paid = await request(app)
      .post(`/api/orders/${orderId}/payments`)
      .set("Authorization", ownerAuth)
      .send({ methodId: "5eed0000-0000-4000-8000-000000000001", amountMinor: totalMinor });
    assert.equal(paid.status, 201);
    assert.equal(paid.body.order.status, "completed");

    tickets = await request(app).get("/api/kitchen/tickets").set("Authorization", ownerAuth);
    assert.equal(tickets.body.tickets.length, 1);
    assert.equal(tickets.body.tickets[0].paid, true);
    const finalServe = await request(app)
      .patch(`/api/kitchen/tickets/${orderId}/items`)
      .set("Authorization", ownerAuth)
      .send({ itemIds: [thirdItemId], kitchenStatus: "served" });
    assert.equal(finalServe.status, 200);
    assert.equal(finalServe.body.ticket, null);
    assert.deepEqual(
      (await request(app).get("/api/kitchen/tickets").set("Authorization", ownerAuth)).body.tickets,
      [],
    );

    const audit = await request(app).get("/api/audit?limit=200").set("Authorization", ownerAuth);
    const kitchenEvents = audit.body.events.filter(
      (event: { action: string }) => event.action === "kitchen.item_status_changed",
    );
    assert.ok(kitchenEvents.length >= 4);
    const preparingEvent = kitchenEvents.find(
      (event: {
        metadata: {
          kitchenStatus: string;
          changes: Array<{ itemId: string; from: string; to: string }>;
        };
      }) =>
        event.metadata.kitchenStatus === "preparing" &&
        event.metadata.changes.some((change) => change.itemId === firstItemId),
    );
    assert.equal(preparingEvent.metadata.changes[0].from, "pending");
    assert.equal(preparingEvent.metadata.changes[0].to, "preparing");
  } finally {
    ctx.cleanup();
  }
});

test("kitchen updates validate order state, item ownership, payloads, and permissions", async () => {
  const ctx = await createKitchenContext();
  try {
    const { app, ownerAuth, productId } = ctx;
    const { tableId } = await createFloorTable(app, ownerAuth);
    const chefAuth = await createTestUser(app, ownerAuth, "chef1", "chef");
    const managerAuth = await createTestUser(app, ownerAuth, "manager1", "manager");
    const cashierAuth = await createTestUser(app, ownerAuth, "cashier1", "cashier");
    const serverAuth = await createTestUser(app, ownerAuth, "server1", "server");

    const order = await request(app)
      .post("/api/orders")
      .set("Authorization", ownerAuth)
      .send({ orderType: "dine_in", tableId });
    const orderId = order.body.order.id as string;
    const otherOrder = await request(app)
      .post("/api/orders")
      .set("Authorization", ownerAuth)
      .send({ orderType: "takeaway" });
    const otherOrderId = otherOrder.body.order.id as string;
    const item = await request(app)
      .post(`/api/orders/${orderId}/items`)
      .set("Authorization", ownerAuth)
      .send({ productId });
    assert.equal(item.status, 201);
    const itemId = item.body.order.items[0].id as string;
    const otherItem = await request(app)
      .post(`/api/orders/${otherOrderId}/items`)
      .set("Authorization", ownerAuth)
      .send({ productId });
    const otherItemId = otherItem.body.order.items[0].id as string;

    assert.equal((await request(app).get("/api/kitchen/tickets")).status, 401);
    assert.equal((await request(app).patch(`/api/kitchen/tickets/${orderId}/items`)).status, 401);
    assert.equal(
      (await request(app).get("/api/kitchen/tickets").set("Authorization", cashierAuth)).status,
      403,
    );
    assert.equal(
      (await request(app).get("/api/kitchen/tickets").set("Authorization", serverAuth)).status,
      403,
    );
    assert.equal(
      (
        await request(app)
          .patch(`/api/kitchen/tickets/${orderId}/items`)
          .set("Authorization", cashierAuth)
          .send({ itemIds: [itemId], kitchenStatus: "preparing" })
      ).status,
      403,
    );

    const chefView = await request(app).get("/api/kitchen/tickets").set("Authorization", chefAuth);
    assert.equal(chefView.status, 200);
    assert.equal(chefView.body.tickets.length, 2);
    assert.deepEqual(
      chefView.body.tickets.map((ticket: { orderNumber: number }) => ticket.orderNumber),
      [1, 2],
    );

    const chefUpdate = await request(app)
      .patch(`/api/kitchen/tickets/${orderId}/items`)
      .set("Authorization", chefAuth)
      .send({ itemIds: [itemId], kitchenStatus: "preparing" });
    assert.equal(chefUpdate.status, 200);
    const managerUpdate = await request(app)
      .patch(`/api/kitchen/tickets/${orderId}/items`)
      .set("Authorization", managerAuth)
      .send({ itemIds: [itemId], kitchenStatus: "ready" });
    assert.equal(managerUpdate.status, 200);

    const wrongOrderItem = await request(app)
      .patch(`/api/kitchen/tickets/${orderId}/items`)
      .set("Authorization", ownerAuth)
      .send({ itemIds: [otherItemId], kitchenStatus: "ready" });
    assert.equal(wrongOrderItem.status, 404);
    assert.equal(wrongOrderItem.body.error.code, "order_item_not_found");
    assert.equal(
      (
        await request(app)
          .patch(`/api/kitchen/tickets/missing/items`)
          .set("Authorization", ownerAuth)
          .send({ itemIds: [itemId], kitchenStatus: "ready" })
      ).status,
      404,
    );

    for (const body of [
      { itemIds: [], kitchenStatus: "ready" },
      { itemIds: [itemId, itemId], kitchenStatus: "ready" },
      { itemIds: [itemId], kitchenStatus: "burning" },
      { itemIds: [itemId], kitchenStatus: "ready", totalMinor: 0 },
    ]) {
      const response = await request(app)
        .patch(`/api/kitchen/tickets/${orderId}/items`)
        .set("Authorization", ownerAuth)
        .send(body);
      assert.equal(response.status, 400, JSON.stringify(body));
      assert.equal(response.body.error.code, "validation_error");
    }

    const cancelled = await request(app)
      .post(`/api/orders/${orderId}/cancel`)
      .set("Authorization", ownerAuth)
      .send({});
    assert.equal(cancelled.status, 200);
    assert.equal(
      (
        await request(app)
          .patch(`/api/kitchen/tickets/${orderId}/items`)
          .set("Authorization", ownerAuth)
          .send({ itemIds: [itemId], kitchenStatus: "served" })
      ).body.error.code,
      "order_not_in_kitchen",
    );
    const remaining = await request(app)
      .get("/api/kitchen/tickets")
      .set("Authorization", ownerAuth);
    assert.deepEqual(
      remaining.body.tickets.map((ticket: { orderId: string }) => ticket.orderId),
      [otherOrderId],
    );
  } finally {
    ctx.cleanup();
  }
});

test("tables-kitchen migration marks historical completed and cancelled items served", () => {
  const database = openDatabase(":memory:");
  try {
    runMigrations(database, MIGRATIONS.slice(0, 5));
    const timestamp = "2026-01-01T00:00:00.000Z";
    const insertOrder = database.prepare(
      `INSERT INTO orders (id, order_number, order_type, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    insertOrder.run("open-order", 1, "dine_in", "open", timestamp, timestamp);
    insertOrder.run("completed-order", 2, "takeaway", "completed", timestamp, timestamp);
    insertOrder.run("cancelled-order", 3, "takeaway", "cancelled", timestamp, timestamp);
    const insertItem = database.prepare(
      `INSERT INTO order_items (
        id, order_id, product_name, unit_price_minor, quantity, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    insertItem.run("open-item", "open-order", "Coffee", 500, 1, timestamp, timestamp);
    insertItem.run("completed-item", "completed-order", "Tea", 300, 1, timestamp, timestamp);
    insertItem.run("cancelled-item", "cancelled-order", "Cake", 700, 1, timestamp, timestamp);

    const migration = runMigrations(database, MIGRATIONS.slice(0, 6));
    assert.equal(migration.fromVersion, 5);
    assert.equal(migration.toVersion, 6);
    assert.deepEqual(migration.applied, [{ version: 6, name: "tables-kitchen" }]);

    const rows = database
      .prepare("SELECT id, kitchen_status, kitchen_updated_at FROM order_items ORDER BY id")
      .all() as Array<{ id: string; kitchen_status: string; kitchen_updated_at: string | null }>;
    assert.deepEqual(
      rows.map((row) => [row.id, row.kitchen_status, row.kitchen_updated_at]),
      [
        ["cancelled-item", "served", null],
        ["completed-item", "served", null],
        ["open-item", "pending", null],
      ],
    );
    const order = database.prepare("SELECT table_id FROM orders WHERE id = 'open-order'").get() as {
      table_id: string | null;
    };
    assert.equal(order.table_id, null);
  } finally {
    database.close();
  }
});
