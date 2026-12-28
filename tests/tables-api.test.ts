import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { Express } from "express";
import request from "supertest";
import { createKdsApp } from "../main/kds-server";
import { createPosApp } from "../main/server";
import { createServerApp } from "../main/server-app";
import { loginAs, setupAndLogin, TEST_JWT_SECRET } from "./helpers/auth-fixtures";
import { createStaticFixture, createTestDatabase } from "./helpers/fixtures";

interface TablesContext {
  app: Express;
  ownerToken: string;
  ownerAuth: string;
  cleanup(): void;
}

function bearer(token: string): string {
  return `Bearer ${token}`;
}

async function createUser(
  app: Express,
  auth: string,
  username: string,
  role: "owner" | "manager" | "cashier" | "server" | "chef",
): Promise<string> {
  const created = await request(app)
    .post("/api/users")
    .set("Authorization", auth)
    .send({ username, displayName: username, role, password: "StaffPass123" });
  assert.equal(created.status, 201);
  return bearer((await loginAs(app, username, "StaffPass123")).token);
}

async function createTablesContext(): Promise<TablesContext> {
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
  return {
    app,
    ownerToken: owner.token,
    ownerAuth: bearer(owner.token),
    cleanup() {
      database.close();
      fs.rmSync(staticDir, { recursive: true, force: true });
    },
  };
}

async function seedTables(
  app: Express,
  auth: string,
): Promise<{
  mainFloorId: string;
  terraceFloorId: string;
  table1Id: string;
  table2Id: string;
}> {
  const main = await request(app)
    .post("/api/tables/floors")
    .set("Authorization", auth)
    .send({ name: "Main Hall", sortOrder: 2 });
  assert.equal(main.status, 201);
  const terrace = await request(app)
    .post("/api/tables/floors")
    .set("Authorization", auth)
    .send({ name: "Terrace", sortOrder: 1 });
  assert.equal(terrace.status, 201);
  const table1 = await request(app)
    .post("/api/tables/tables")
    .set("Authorization", auth)
    .send({ floorId: main.body.floor.id, name: "T1", seats: 4, sortOrder: 1 });
  assert.equal(table1.status, 201);
  const table2 = await request(app)
    .post("/api/tables/tables")
    .set("Authorization", auth)
    .send({ floorId: main.body.floor.id, name: "T2", seats: 2, sortOrder: 2 });
  assert.equal(table2.status, 201);
  return {
    mainFloorId: main.body.floor.id as string,
    terraceFloorId: terrace.body.floor.id as string,
    table1Id: table1.body.table.id as string,
    table2Id: table2.body.table.id as string,
  };
}

test("floor and table CRUD enforce permissions, uniqueness, and cascades", async () => {
  const ctx = await createTablesContext();
  try {
    const { app, ownerAuth } = ctx;
    assert.equal((await request(app).get("/api/tables/floors")).status, 401);
    assert.equal((await request(app).get("/api/tables/tables")).status, 401);

    const main = await request(app)
      .post("/api/tables/floors")
      .set("Authorization", ownerAuth)
      .send({ name: "  Main Hall ", sortOrder: 2 });
    assert.equal(main.status, 201);
    assert.equal(main.body.floor.name, "Main Hall");
    assert.equal(main.body.floor.sortOrder, 2);
    const mainFloorId = main.body.floor.id as string;
    const terrace = await request(app)
      .post("/api/tables/floors")
      .set("Authorization", ownerAuth)
      .send({ name: "Terrace", sortOrder: 1 });
    assert.equal(terrace.status, 201);

    const floors = await request(app).get("/api/tables/floors").set("Authorization", ownerAuth);
    assert.deepEqual(
      floors.body.floors.map((floor: { name: string }) => floor.name),
      ["Terrace", "Main Hall"],
    );

    const duplicateFloor = await request(app)
      .post("/api/tables/floors")
      .set("Authorization", ownerAuth)
      .send({ name: "terrace" });
    assert.equal(duplicateFloor.status, 409);
    assert.equal(duplicateFloor.body.error.code, "floor_name_taken");

    const renamedFloor = await request(app)
      .patch(`/api/tables/floors/${mainFloorId}`)
      .set("Authorization", ownerAuth)
      .send({ name: "Indoor", sortOrder: 5 });
    assert.equal(renamedFloor.status, 200);
    assert.equal(renamedFloor.body.floor.name, "Indoor");
    assert.equal(renamedFloor.body.floor.sortOrder, 5);
    assert.equal(
      (
        await request(app)
          .patch(`/api/tables/floors/${mainFloorId}`)
          .set("Authorization", ownerAuth)
          .send({ name: "terrace" })
      ).status,
      409,
    );
    assert.equal(
      (
        await request(app)
          .patch("/api/tables/floors/missing")
          .set("Authorization", ownerAuth)
          .send({ name: "X" })
      ).status,
      404,
    );

    const cashierAuth = await createUser(app, ownerAuth, "cashier1", "cashier");
    const serverAuth = await createUser(app, ownerAuth, "server1", "server");
    const chefAuth = await createUser(app, ownerAuth, "chef1", "chef");

    assert.equal(
      (await request(app).get("/api/tables/floors").set("Authorization", cashierAuth)).status,
      200,
    );
    assert.equal(
      (await request(app).get("/api/tables/tables").set("Authorization", chefAuth)).status,
      403,
    );
    assert.equal(
      (
        await request(app)
          .post("/api/tables/floors")
          .set("Authorization", cashierAuth)
          .send({ name: "Cashier Floor" })
      ).status,
      403,
    );
    assert.equal(
      (
        await request(app)
          .post("/api/tables/floors")
          .set("Authorization", serverAuth)
          .send({ name: "Server Floor" })
      ).status,
      201,
    );

    const table1 = await request(app)
      .post("/api/tables/tables")
      .set("Authorization", serverAuth)
      .send({ floorId: mainFloorId, name: " T1 ", seats: 4 });
    assert.equal(table1.status, 201);
    const table1Id = table1.body.table.id as string;
    assert.equal(table1.body.table.name, "T1");
    assert.equal(table1.body.table.floorName, "Indoor");
    assert.equal(table1.body.table.status, "available");
    assert.equal(table1.body.table.activeOrder, null);

    const duplicateTable = await request(app)
      .post("/api/tables/tables")
      .set("Authorization", serverAuth)
      .send({ floorId: mainFloorId, name: "t1" });
    assert.equal(duplicateTable.status, 409);
    assert.equal(duplicateTable.body.error.code, "table_name_taken");

    const table2 = await request(app)
      .post("/api/tables/tables")
      .set("Authorization", ownerAuth)
      .send({ floorId: mainFloorId, name: "T1", seats: 2 });
    assert.equal(table2.status, 409);

    const otherFloorTable = await request(app)
      .post("/api/tables/tables")
      .set("Authorization", ownerAuth)
      .send({ floorId: terrace.body.floor.id, name: "T1", seats: 2, active: false });
    assert.equal(otherFloorTable.status, 201);
    assert.equal(otherFloorTable.body.table.status, "inactive");

    for (const [payload, field] of [
      [{ floorId: "missing", name: "T9" }, "floorId"],
      [{ floorId: mainFloorId, name: "T9", seats: 100 }, "seats"],
      [{ floorId: mainFloorId, name: "T9", extra: true }, "extra"],
    ] as const) {
      const response = await request(app)
        .post("/api/tables/tables")
        .set("Authorization", ownerAuth)
        .send(payload);
      assert.equal(response.status, 400);
      assert.ok(
        response.body.error.issues.some((issue: { field: string }) => issue.field === field),
        field,
      );
    }

    const movedTable = await request(app)
      .patch(`/api/tables/tables/${otherFloorTable.body.table.id}`)
      .set("Authorization", ownerAuth)
      .send({ floorId: mainFloorId, name: "T2", seats: 6, active: true });
    assert.equal(movedTable.status, 200);
    assert.equal(movedTable.body.table.floorId, mainFloorId);
    assert.equal(movedTable.body.table.name, "T2");
    assert.equal(movedTable.body.table.seats, 6);
    assert.equal(movedTable.body.table.status, "available");

    const conflictMove = await request(app)
      .patch(`/api/tables/tables/${table1Id}`)
      .set("Authorization", ownerAuth)
      .send({ name: "t2" });
    assert.equal(conflictMove.status, 409);
    assert.equal(conflictMove.body.error.code, "table_name_taken");
    assert.equal(
      (
        await request(app)
          .patch("/api/tables/tables/missing")
          .set("Authorization", ownerAuth)
          .send({ seats: 2 })
      ).status,
      404,
    );

    const listed = await request(app).get("/api/tables/tables").set("Authorization", ownerAuth);
    assert.deepEqual(
      listed.body.tables.map((table: { name: string }) => table.name),
      ["T1", "T2"],
    );

    assert.equal(
      (
        await request(app)
          .delete(`/api/tables/tables/${movedTable.body.table.id}`)
          .set("Authorization", ownerAuth)
      ).status,
      200,
    );
    assert.equal(
      (await request(app).delete("/api/tables/tables/missing").set("Authorization", ownerAuth))
        .status,
      404,
    );

    const tableCountBeforeFloorDelete = (
      await request(app).get("/api/tables/tables").set("Authorization", ownerAuth)
    ).body.tables.length as number;
    assert.equal(tableCountBeforeFloorDelete, 1);
    assert.equal(
      (
        await request(app)
          .delete(`/api/tables/floors/${mainFloorId}`)
          .set("Authorization", ownerAuth)
      ).status,
      200,
    );
    assert.equal(
      (await request(app).get("/api/tables/tables").set("Authorization", ownerAuth)).body.tables
        .length,
      0,
    );

    const audit = await request(app).get("/api/audit?limit=200").set("Authorization", ownerAuth);
    const actions = audit.body.events.map((event: { action: string }) => event.action);
    for (const action of [
      "floor.created",
      "floor.updated",
      "floor.deleted",
      "table.created",
      "table.updated",
      "table.deleted",
    ]) {
      assert.ok(actions.includes(action), action);
    }
  } finally {
    ctx.cleanup();
  }
});

test("table occupancy follows active orders and protects tables and floors", async () => {
  const ctx = await createTablesContext();
  try {
    const { app, ownerAuth } = ctx;
    const seed = await seedTables(app, ownerAuth);
    const inactiveTable = await request(app)
      .post("/api/tables/tables")
      .set("Authorization", ownerAuth)
      .send({ floorId: seed.mainFloorId, name: "T3", active: false });
    assert.equal(inactiveTable.status, 201);

    const product = await request(app)
      .post("/api/catalog/products")
      .set("Authorization", ownerAuth)
      .send({ name: "Coffee", priceMinor: 1000 });
    assert.equal(product.status, 201);
    const productId = product.body.product.id as string;
    const cashierAuth = await createUser(app, ownerAuth, "cashier1", "cashier");

    const invalidCreates = [
      [{ orderType: "takeaway", tableId: seed.table1Id }, "tableId"],
      [{ orderType: "dine_in", tableId: "missing" }, "tableId"],
      [{ orderType: "dine_in", tableId: inactiveTable.body.table.id }, "tableId"],
    ] as const;
    for (const [payload, field] of invalidCreates) {
      const response = await request(app)
        .post("/api/orders")
        .set("Authorization", ownerAuth)
        .send(payload);
      assert.equal(response.status, 400, JSON.stringify(payload));
      assert.ok(
        response.body.error.issues.some((issue: { field: string }) => issue.field === field),
        field,
      );
    }

    const first = await request(app)
      .post("/api/orders")
      .set("Authorization", cashierAuth)
      .send({ orderType: "dine_in", tableId: seed.table1Id, notes: "Window" });
    assert.equal(first.status, 201);
    assert.equal(first.body.order.tableId, seed.table1Id);
    assert.equal(first.body.order.tableName, "T1");
    const firstId = first.body.order.id as string;

    let tables = await request(app).get("/api/tables/tables").set("Authorization", ownerAuth);
    let table1 = tables.body.tables.find((table: { id: string }) => table.id === seed.table1Id);
    assert.equal(table1.status, "occupied");
    assert.deepEqual(table1.activeOrder, { id: firstId, orderNumber: 1, status: "open" });

    const occupiedCreate = await request(app)
      .post("/api/orders")
      .set("Authorization", ownerAuth)
      .send({ orderType: "dine_in", tableId: seed.table1Id });
    assert.equal(occupiedCreate.status, 409);
    assert.equal(occupiedCreate.body.error.code, "table_occupied");

    assert.equal(
      (
        await request(app)
          .patch(`/api/tables/tables/${seed.table1Id}`)
          .set("Authorization", ownerAuth)
          .send({ active: false })
      ).status,
      409,
    );
    assert.equal(
      (
        await request(app)
          .delete(`/api/tables/tables/${seed.table1Id}`)
          .set("Authorization", ownerAuth)
      ).status,
      409,
    );
    assert.equal(
      (
        await request(app)
          .delete(`/api/tables/floors/${seed.mainFloorId}`)
          .set("Authorization", ownerAuth)
      ).body.error.code,
      "floor_has_active_orders",
    );

    assert.equal(
      (await request(app).post(`/api/orders/${firstId}/hold`).set("Authorization", ownerAuth))
        .status,
      200,
    );
    const heldCreate = await request(app)
      .post("/api/orders")
      .set("Authorization", ownerAuth)
      .send({ orderType: "dine_in", tableId: seed.table1Id });
    assert.equal(heldCreate.status, 409);
    assert.equal(heldCreate.body.error.code, "table_occupied");
    tables = await request(app).get("/api/tables/tables").set("Authorization", ownerAuth);
    table1 = tables.body.tables.find((table: { id: string }) => table.id === seed.table1Id);
    assert.equal(table1.activeOrder.status, "held");

    assert.equal(
      (await request(app).post(`/api/orders/${firstId}/resume`).set("Authorization", ownerAuth))
        .status,
      200,
    );

    const movedOrder = await request(app)
      .patch(`/api/orders/${firstId}`)
      .set("Authorization", ownerAuth)
      .send({ tableId: seed.table2Id });
    assert.equal(movedOrder.status, 200);
    assert.equal(movedOrder.body.order.tableId, seed.table2Id);
    assert.equal(movedOrder.body.order.tableName, "T2");

    tables = await request(app).get("/api/tables/tables").set("Authorization", ownerAuth);
    table1 = tables.body.tables.find((table: { id: string }) => table.id === seed.table1Id);
    const table2 = tables.body.tables.find((table: { id: string }) => table.id === seed.table2Id);
    assert.equal(table1.status, "available");
    assert.equal(table2.status, "occupied");

    const movedConflict = await request(app)
      .patch(`/api/orders/${firstId}`)
      .set("Authorization", ownerAuth)
      .send({ tableId: inactiveTable.body.table.id });
    assert.equal(movedConflict.status, 400);
    assert.equal(movedConflict.body.error.issues[0].field, "tableId");

    const toTakeaway = await request(app)
      .patch(`/api/orders/${firstId}`)
      .set("Authorization", ownerAuth)
      .send({ orderType: "takeaway" });
    assert.equal(toTakeaway.status, 200);
    assert.equal(toTakeaway.body.order.tableId, null);
    assert.equal(toTakeaway.body.order.tableName, null);

    const tableWhileTakeaway = await request(app)
      .patch(`/api/orders/${firstId}`)
      .set("Authorization", ownerAuth)
      .send({ tableId: seed.table1Id });
    assert.equal(tableWhileTakeaway.status, 400);
    assert.equal(tableWhileTakeaway.body.error.issues[0].field, "tableId");

    const backToDineIn = await request(app)
      .patch(`/api/orders/${firstId}`)
      .set("Authorization", ownerAuth)
      .send({ orderType: "dine_in", tableId: seed.table1Id });
    assert.equal(backToDineIn.status, 200);
    assert.equal(backToDineIn.body.order.tableName, "T1");

    const cancelled = await request(app)
      .post(`/api/orders/${firstId}/cancel`)
      .set("Authorization", ownerAuth)
      .send({});
    assert.equal(cancelled.status, 200);
    const nextOnTable1 = await request(app)
      .post("/api/orders")
      .set("Authorization", ownerAuth)
      .send({ orderType: "dine_in", tableId: seed.table1Id });
    assert.equal(nextOnTable1.status, 201);
    const secondId = nextOnTable1.body.order.id as string;

    const addItem = await request(app)
      .post(`/api/orders/${secondId}/items`)
      .set("Authorization", ownerAuth)
      .send({ productId, quantity: 1 });
    assert.equal(addItem.status, 201);
    const zeroTotal = await request(app)
      .patch(`/api/orders/${secondId}`)
      .set("Authorization", ownerAuth)
      .send({ discount: { type: "percent", basisPoints: 10_000 } });
    assert.equal(zeroTotal.status, 200);
    assert.equal(
      (await request(app).post(`/api/orders/${secondId}/complete`).set("Authorization", ownerAuth))
        .status,
      200,
    );

    tables = await request(app).get("/api/tables/tables").set("Authorization", ownerAuth);
    table1 = tables.body.tables.find((table: { id: string }) => table.id === seed.table1Id);
    assert.equal(table1.status, "available");
    assert.equal(table1.activeOrder, null);

    const summaries = await request(app).get("/api/orders").set("Authorization", ownerAuth);
    const firstSummary = summaries.body.orders.find(
      (summary: { id: string }) => summary.id === firstId,
    );
    const secondSummary = summaries.body.orders.find(
      (summary: { id: string }) => summary.id === secondId,
    );
    assert.equal(firstSummary.tableId, seed.table1Id);
    assert.equal(firstSummary.tableName, "T1");
    assert.equal(secondSummary.tableId, seed.table1Id);
    assert.equal(secondSummary.tableName, "T1");

    assert.equal(
      (
        await request(app)
          .delete(`/api/tables/tables/${seed.table1Id}`)
          .set("Authorization", ownerAuth)
      ).status,
      200,
    );
    const detached = await request(app)
      .get(`/api/orders/${secondId}`)
      .set("Authorization", ownerAuth);
    assert.equal(detached.body.order.tableId, null);
    assert.equal(detached.body.order.tableName, null);

    const audit = await request(app).get("/api/audit?limit=100").set("Authorization", ownerAuth);
    const createdEvent = audit.body.events.find(
      (event: { action: string; entityId: string }) =>
        event.action === "order.created" && event.entityId === firstId,
    );
    assert.equal(createdEvent.metadata.tableId, seed.table1Id);
  } finally {
    ctx.cleanup();
  }
});

test("KDS and Server App share sessions and expose only their scoped APIs", async () => {
  const staticDir = createStaticFixture();
  const database = createTestDatabase();
  const mediaDir = path.join(staticDir, "media");
  fs.mkdirSync(path.join(mediaDir, "products"), { recursive: true });
  fs.writeFileSync(path.join(mediaDir, "products", "sample.webp"), "RIFF-test");
  const posApp = createPosApp({
    staticDir,
    mediaDir,
    database,
    jwtSecret: TEST_JWT_SECRET,
    version: "1.0.0",
  });
  const kdsApp = createKdsApp({
    staticDir,
    database,
    jwtSecret: TEST_JWT_SECRET,
    version: "1.0.0",
  });
  const serverApp = createServerApp({
    staticDir,
    mediaDir,
    database,
    jwtSecret: TEST_JWT_SECRET,
    version: "1.0.0",
  });

  try {
    const owner = await setupAndLogin(posApp);
    const ownerAuth = bearer(owner.token);
    const seed = await seedTables(posApp, ownerAuth);
    await createUser(posApp, ownerAuth, "chef1", "chef");
    await createUser(posApp, ownerAuth, "server1", "server");

    const ownerKds = await request(kdsApp)
      .get("/api/kitchen/tickets")
      .set("Authorization", ownerAuth);
    assert.equal(ownerKds.status, 200);
    assert.deepEqual(ownerKds.body.tickets, []);

    const chefLogin = await request(kdsApp)
      .post("/api/auth/login")
      .send({ username: "chef1", password: "StaffPass123" });
    assert.equal(chefLogin.status, 200);
    const chefAuth = bearer(chefLogin.body.token as string);
    assert.equal(
      (await request(kdsApp).get("/api/kitchen/tickets").set("Authorization", chefAuth)).status,
      200,
    );
    assert.equal(
      (await request(posApp).get("/api/orders").set("Authorization", chefAuth)).status,
      200,
    );
    assert.equal(
      (await request(kdsApp).get("/api/tables/tables").set("Authorization", chefAuth)).status,
      404,
    );

    const serverLogin = await request(serverApp)
      .post("/api/auth/login")
      .send({ username: "server1", password: "StaffPass123" });
    assert.equal(serverLogin.status, 200);
    const serverAuth = bearer(serverLogin.body.token as string);

    const serverTables = await request(serverApp)
      .get("/api/tables/tables")
      .set("Authorization", serverAuth);
    assert.equal(serverTables.status, 200);
    assert.equal(serverTables.body.tables.length, 2);
    assert.equal(
      (await request(serverApp).get("/api/store/profile").set("Authorization", serverAuth)).status,
      200,
    );
    assert.equal(
      (await request(serverApp).get("/api/catalog/products").set("Authorization", serverAuth))
        .status,
      200,
    );
    const serverOrder = await request(serverApp)
      .post("/api/orders")
      .set("Authorization", serverAuth)
      .send({ orderType: "dine_in", tableId: seed.table2Id });
    assert.equal(serverOrder.status, 201);
    assert.equal(serverOrder.body.order.tableName, "T2");
    assert.equal(
      (await request(serverApp).get("/api/kitchen/tickets").set("Authorization", serverAuth))
        .status,
      404,
    );
    assert.equal((await request(serverApp).get("/media/products/sample.webp")).status, 200);
  } finally {
    database.close();
    fs.rmSync(staticDir, { recursive: true, force: true });
  }
});
