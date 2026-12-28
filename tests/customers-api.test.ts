import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { Express } from "express";
import request from "supertest";
import { createPosApp } from "../main/server";
import { loginAs, setupAndLogin, TEST_JWT_SECRET } from "./helpers/auth-fixtures";
import { createStaticFixture, createTestDatabase } from "./helpers/fixtures";

interface CustomersContext {
  app: Express;
  ownerAuth: string;
  ownerId: string;
  cleanup(): void;
}

function bearer(token: string): string {
  return `Bearer ${token}`;
}

async function createCustomersContext(): Promise<CustomersContext> {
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
    ownerAuth: bearer(owner.token),
    ownerId: owner.user.id,
    cleanup() {
      database.close();
      fs.rmSync(staticDir, { recursive: true, force: true });
    },
  };
}

async function createUser(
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
  return bearer((await loginAs(app, username, "StaffPass123")).token);
}

test("customer CRUD enforces permissions, validation, search, uniqueness, and delete guards", async () => {
  const ctx = await createCustomersContext();
  try {
    const { app, ownerAuth } = ctx;
    assert.equal((await request(app).get("/api/customers")).status, 401);

    const cashierAuth = await createUser(app, ownerAuth, "cashier1", "cashier");
    const serverAuth = await createUser(app, ownerAuth, "server1", "server");
    const chefAuth = await createUser(app, ownerAuth, "chef1", "chef");

    const invalid = await request(app)
      .post("/api/customers")
      .set("Authorization", ownerAuth)
      .send({ name: "", phone: "bad", email: "nope", loyaltyPoints: 10 });
    assert.equal(invalid.status, 400);
    const invalidFields = invalid.body.error.issues.map((issue: { field: string }) => issue.field);
    for (const field of ["name", "phone", "email", "loyaltyPoints"]) {
      assert.ok(invalidFields.includes(field), field);
    }

    const created = await request(app).post("/api/customers").set("Authorization", ownerAuth).send({
      name: "  Mona Ali ",
      phone: "+20 (100) 123-4567",
      email: "mona@example.com",
      notes: " Window seat ",
    });
    assert.equal(created.status, 201);
    const mona = created.body.customer;
    assert.equal(mona.name, "Mona Ali");
    assert.equal(mona.phone, "+201001234567");
    assert.equal(mona.email, "mona@example.com");
    assert.equal(mona.notes, "Window seat");
    assert.equal(mona.active, true);
    assert.equal(mona.loyaltyPoints, 0);
    assert.equal(mona.completedOrdersCount, 0);
    assert.equal(mona.totalSpentMinor, 0);
    assert.equal(mona.lastOrderAt, null);
    assert.deepEqual(mona.loyaltyEntries, []);

    const duplicatePhone = await request(app)
      .post("/api/customers")
      .set("Authorization", cashierAuth)
      .send({ name: "Other", phone: "+201001234567" });
    assert.equal(duplicatePhone.status, 409);
    assert.equal(duplicatePhone.body.error.code, "customer_phone_taken");

    const omar = await request(app)
      .post("/api/customers")
      .set("Authorization", cashierAuth)
      .send({ name: "Omar", phone: "0100 999 8888", active: false });
    assert.equal(omar.status, 201);
    assert.equal(omar.body.customer.active, false);
    const omarId = omar.body.customer.id as string;

    assert.equal(
      (await request(app).get("/api/customers").set("Authorization", serverAuth)).status,
      200,
    );
    assert.equal(
      (await request(app).get("/api/customers").set("Authorization", chefAuth)).status,
      403,
    );
    assert.equal(
      (
        await request(app)
          .post("/api/customers")
          .set("Authorization", serverAuth)
          .send({ name: "Nope", phone: "01000000000" })
      ).status,
      403,
    );

    const byName = await request(app)
      .get("/api/customers?search=mona")
      .set("Authorization", serverAuth);
    assert.deepEqual(
      byName.body.customers.map((customer: { name: string }) => customer.name),
      ["Mona Ali"],
    );
    const byPhone = await request(app)
      .get("/api/customers?search=9998888")
      .set("Authorization", ownerAuth);
    assert.equal(byPhone.body.customers[0].id, omarId);
    const activeOnly = await request(app)
      .get("/api/customers?active=true")
      .set("Authorization", ownerAuth);
    assert.equal(activeOnly.body.customers.length, 1);
    const inactiveOnly = await request(app)
      .get("/api/customers?active=false")
      .set("Authorization", ownerAuth);
    assert.equal(inactiveOnly.body.customers[0].id, omarId);
    assert.equal(
      (await request(app).get("/api/customers?active=all").set("Authorization", ownerAuth)).status,
      400,
    );

    const updated = await request(app)
      .patch(`/api/customers/${mona.id}`)
      .set("Authorization", ownerAuth)
      .send({ email: "mona.new@example.com", active: false });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.customer.email, "mona.new@example.com");
    assert.equal(updated.body.customer.active, false);

    const conflict = await request(app)
      .patch(`/api/customers/${mona.id}`)
      .set("Authorization", ownerAuth)
      .send({ phone: "0100 999 8888" });
    assert.equal(conflict.status, 409);
    assert.equal(conflict.body.error.code, "customer_phone_taken");
    assert.equal(
      (
        await request(app)
          .patch("/api/customers/missing")
          .set("Authorization", ownerAuth)
          .send({ name: "X" })
      ).status,
      404,
    );

    assert.equal(
      (await request(app).delete(`/api/customers/${omarId}`).set("Authorization", ownerAuth))
        .status,
      200,
    );
    assert.equal(
      (await request(app).get(`/api/customers/${omarId}`).set("Authorization", ownerAuth)).status,
      404,
    );

    const reactivated = await request(app)
      .patch(`/api/customers/${mona.id}`)
      .set("Authorization", ownerAuth)
      .send({ active: true });
    assert.equal(reactivated.status, 200);

    const product = await request(app)
      .post("/api/catalog/products")
      .set("Authorization", ownerAuth)
      .send({ name: "Coffee", priceMinor: 1000 });
    assert.equal(product.status, 201);
    const order = await request(app)
      .post("/api/orders")
      .set("Authorization", ownerAuth)
      .send({ orderType: "takeaway", customerId: mona.id });
    assert.equal(order.status, 201);
    assert.equal(order.body.order.customerId, mona.id);
    assert.equal(order.body.order.customerName, "Mona Ali");
    assert.equal(
      (await request(app).delete(`/api/customers/${mona.id}`).set("Authorization", ownerAuth)).body
        .error.code,
      "customer_has_orders",
    );

    const audit = await request(app).get("/api/audit?limit=200").set("Authorization", ownerAuth);
    const actions = audit.body.events.map((event: { action: string }) => event.action);
    for (const action of ["customer.created", "customer.updated", "customer.deleted"]) {
      assert.ok(actions.includes(action), action);
    }
    const createdEvent = audit.body.events.find(
      (event: { action: string; entityId: string }) =>
        event.action === "customer.created" && event.entityId === mona.id,
    );
    assert.equal(createdEvent.metadata.phone, "+201001234567");
  } finally {
    ctx.cleanup();
  }
});

test("orders attach active customers, preserve history on deactivation, and list customer names", async () => {
  const ctx = await createCustomersContext();
  try {
    const { app, ownerAuth } = ctx;
    const first = await request(app)
      .post("/api/customers")
      .set("Authorization", ownerAuth)
      .send({ name: "First", phone: "01001111111" });
    const second = await request(app)
      .post("/api/customers")
      .set("Authorization", ownerAuth)
      .send({ name: "Second", phone: "01002222222" });
    const firstId = first.body.customer.id as string;
    const secondId = second.body.customer.id as string;

    for (const [payload, field] of [
      [{ orderType: "takeaway", customerId: "missing" }, "customerId"],
      [{ orderType: "takeaway", customerId: 5 }, "customerId"],
    ] as const) {
      const response = await request(app)
        .post("/api/orders")
        .set("Authorization", ownerAuth)
        .send(payload);
      assert.equal(response.status, 400);
      assert.ok(
        response.body.error.issues.some((issue: { field: string }) => issue.field === field),
        field,
      );
    }

    const created = await request(app)
      .post("/api/orders")
      .set("Authorization", ownerAuth)
      .send({ orderType: "dine_in", customerId: firstId });
    assert.equal(created.status, 201);
    const orderId = created.body.order.id as string;
    assert.equal(created.body.order.customerName, "First");

    const switched = await request(app)
      .patch(`/api/orders/${orderId}`)
      .set("Authorization", ownerAuth)
      .send({ customerId: secondId });
    assert.equal(switched.status, 200);
    assert.equal(switched.body.order.customerId, secondId);
    assert.equal(switched.body.order.customerName, "Second");

    assert.equal(
      (
        await request(app)
          .patch(`/api/customers/${secondId}`)
          .set("Authorization", ownerAuth)
          .send({ active: false })
      ).status,
      200,
    );
    const notesUpdate = await request(app)
      .patch(`/api/orders/${orderId}`)
      .set("Authorization", ownerAuth)
      .send({ notes: "Still allowed" });
    assert.equal(notesUpdate.status, 200);
    assert.equal(notesUpdate.body.order.customerId, secondId);
    assert.equal(notesUpdate.body.order.customerName, "Second");
    const attachInactive = await request(app)
      .patch(`/api/orders/${orderId}`)
      .set("Authorization", ownerAuth)
      .send({ customerId: secondId, notes: "Invalid attach" });
    // Re-sending the same customer id from an already attached inactive customer is allowed only
    // for unrelated fields; switching to another inactive customer must fail.
    assert.equal(attachInactive.status, 200);
    const third = await request(app)
      .post("/api/orders")
      .set("Authorization", ownerAuth)
      .send({ orderType: "takeaway" });
    const attachInactiveNew = await request(app)
      .patch(`/api/orders/${third.body.order.id}`)
      .set("Authorization", ownerAuth)
      .send({ customerId: secondId });
    assert.equal(attachInactiveNew.status, 400);
    assert.equal(attachInactiveNew.body.error.issues[0].field, "customerId");

    const cleared = await request(app)
      .patch(`/api/orders/${orderId}`)
      .set("Authorization", ownerAuth)
      .send({ customerId: null });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.body.order.customerId, null);
    assert.equal(cleared.body.order.customerName, null);

    const relinked = await request(app)
      .patch(`/api/orders/${orderId}`)
      .set("Authorization", ownerAuth)
      .send({ customerId: firstId });
    assert.equal(relinked.status, 200);
    const list = await request(app).get("/api/orders").set("Authorization", ownerAuth);
    const summary = list.body.orders.find((entry: { id: string }) => entry.id === orderId);
    assert.equal(summary.customerId, firstId);
    assert.equal(summary.customerName, "First");
  } finally {
    ctx.cleanup();
  }
});

test("loyalty awards on completion, records ledger entries, and supports guarded adjustments", async () => {
  const ctx = await createCustomersContext();
  try {
    const { app, ownerAuth, ownerId } = ctx;
    const customer = await request(app)
      .post("/api/customers")
      .set("Authorization", ownerAuth)
      .send({ name: "Loyal", phone: "01003333333" });
    const customerId = customer.body.customer.id as string;
    const product = await request(app)
      .post("/api/catalog/products")
      .set("Authorization", ownerAuth)
      .send({ name: "Meal", priceMinor: 1250 });
    const productId = product.body.product.id as string;

    const order = await request(app)
      .post("/api/orders")
      .set("Authorization", ownerAuth)
      .send({ orderType: "takeaway", customerId });
    const orderId = order.body.order.id as string;
    const added = await request(app)
      .post(`/api/orders/${orderId}/items`)
      .set("Authorization", ownerAuth)
      .send({ productId, quantity: 1 });
    assert.equal(added.body.order.totalMinor, 1250);

    const beforePay = await request(app)
      .get(`/api/customers/${customerId}`)
      .set("Authorization", ownerAuth);
    assert.equal(beforePay.body.customer.loyaltyPoints, 0);

    const paid = await request(app)
      .post(`/api/orders/${orderId}/payments`)
      .set("Authorization", ownerAuth)
      .send({
        methodId: "5eed0000-0000-4000-8000-000000000001",
        amountMinor: 1250,
      });
    assert.equal(paid.status, 201);
    assert.equal(paid.body.order.status, "completed");

    let detail = (
      await request(app).get(`/api/customers/${customerId}`).set("Authorization", ownerAuth)
    ).body.customer;
    assert.equal(detail.loyaltyPoints, 12);
    assert.equal(detail.completedOrdersCount, 1);
    assert.equal(detail.totalSpentMinor, 1250);
    assert.equal(typeof detail.lastOrderAt, "string");
    assert.equal(detail.loyaltyEntries.length, 1);
    assert.equal(detail.loyaltyEntries[0].points, 12);
    assert.equal(detail.loyaltyEntries[0].reason, "Order #1");
    assert.equal(detail.loyaltyEntries[0].orderId, orderId);
    assert.equal(detail.loyaltyEntries[0].createdByUserId, ownerId);

    // A zero-total completion awards no points.
    const freeOrder = await request(app)
      .post("/api/orders")
      .set("Authorization", ownerAuth)
      .send({ orderType: "takeaway", customerId });
    const freeId = freeOrder.body.order.id as string;
    await request(app)
      .post(`/api/orders/${freeId}/items`)
      .set("Authorization", ownerAuth)
      .send({ productId, quantity: 1 });
    assert.equal(
      (
        await request(app)
          .patch(`/api/orders/${freeId}`)
          .set("Authorization", ownerAuth)
          .send({ discount: { type: "percent", basisPoints: 10_000 } })
      ).status,
      200,
    );
    assert.equal(
      (await request(app).post(`/api/orders/${freeId}/complete`).set("Authorization", ownerAuth))
        .status,
      200,
    );
    detail = (
      await request(app).get(`/api/customers/${customerId}`).set("Authorization", ownerAuth)
    ).body.customer;
    assert.equal(detail.loyaltyPoints, 12);
    assert.equal(detail.loyaltyEntries.length, 1);
    assert.equal(detail.completedOrdersCount, 2);
    assert.equal(detail.totalSpentMinor, 1250);

    const bonus = await request(app)
      .post(`/api/customers/${customerId}/loyalty`)
      .set("Authorization", ownerAuth)
      .send({ points: 5, reason: " Birthday bonus " });
    assert.equal(bonus.status, 200);
    assert.equal(bonus.body.customer.loyaltyPoints, 17);
    assert.equal(bonus.body.customer.loyaltyEntries.length, 2);
    assert.ok(
      bonus.body.customer.loyaltyEntries.some(
        (entry: { points: number; reason: string }) =>
          entry.points === 5 && entry.reason === "Birthday bonus",
      ),
    );

    const redeem = await request(app)
      .post(`/api/customers/${customerId}/loyalty`)
      .set("Authorization", ownerAuth)
      .send({ points: -7, reason: "Redeem" });
    assert.equal(redeem.status, 200);
    assert.equal(redeem.body.customer.loyaltyPoints, 10);

    const tooMuch = await request(app)
      .post(`/api/customers/${customerId}/loyalty`)
      .set("Authorization", ownerAuth)
      .send({ points: -11, reason: "Too much" });
    assert.equal(tooMuch.status, 409);
    assert.equal(tooMuch.body.error.code, "insufficient_loyalty_points");
    assert.equal(
      (await request(app).get(`/api/customers/${customerId}`).set("Authorization", ownerAuth)).body
        .customer.loyaltyPoints,
      10,
    );

    for (const body of [
      { points: 0, reason: "Zero" },
      { points: 5, reason: " " },
      { points: 5, reason: "Bonus", balance: 99 },
    ]) {
      const response = await request(app)
        .post(`/api/customers/${customerId}/loyalty`)
        .set("Authorization", ownerAuth)
        .send(body);
      assert.equal(response.status, 400, JSON.stringify(body));
    }
    assert.equal(
      (
        await request(app)
          .post("/api/customers/missing/loyalty")
          .set("Authorization", ownerAuth)
          .send({ points: 5, reason: "Bonus" })
      ).status,
      404,
    );

    const serverAuth = await createUser(app, ownerAuth, "server1", "server");
    const forbidden = await request(app)
      .post(`/api/customers/${customerId}/loyalty`)
      .set("Authorization", serverAuth)
      .send({ points: 5, reason: "Nope" });
    assert.equal(forbidden.status, 403);

    const refunded = await request(app)
      .post(`/api/orders/${orderId}/refunds`)
      .set("Authorization", ownerAuth)
      .send({
        methodId: "5eed0000-0000-4000-8000-000000000001",
        amountMinor: 250,
      });
    assert.equal(refunded.status, 201);
    detail = (
      await request(app).get(`/api/customers/${customerId}`).set("Authorization", ownerAuth)
    ).body.customer;
    assert.equal(detail.loyaltyPoints, 10);

    const audit = await request(app).get("/api/audit?limit=200").set("Authorization", ownerAuth);
    const actions = audit.body.events.map((event: { action: string }) => event.action);
    assert.ok(actions.includes("customer.loyalty_earned"));
    assert.ok(actions.includes("customer.loyalty_adjusted"));
    const earned = audit.body.events.find(
      (event: { action: string; entityId: string }) =>
        event.action === "customer.loyalty_earned" && event.entityId === customerId,
    );
    assert.equal(earned.metadata.points, 12);
    assert.equal(earned.metadata.orderId, orderId);
  } finally {
    ctx.cleanup();
  }
});
