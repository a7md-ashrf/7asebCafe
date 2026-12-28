import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { Express } from "express";
import request from "supertest";
import { createPosApp } from "../main/server";
import { loginAs, setupAndLogin, TEST_JWT_SECRET } from "./helpers/auth-fixtures";
import { createStaticFixture, createTestDatabase } from "./helpers/fixtures";

interface ReportsContext {
  app: Express;
  database: ReturnType<typeof createTestDatabase>;
  ownerAuth: string;
  cleanup(): void;
}

interface CashCardIds {
  cash: string;
  card: string;
}

function bearer(token: string): string {
  return `Bearer ${token}`;
}

async function createReportsContext(): Promise<ReportsContext> {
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
    database,
    ownerAuth: bearer(owner.token),
    cleanup() {
      database.close();
      fs.rmSync(staticDir, { recursive: true, force: true });
    },
  };
}

async function createUser(
  app: Express,
  ownerAuth: string,
  username: string,
  role: "manager" | "cashier" | "server" | "chef",
): Promise<string> {
  const created = await request(app)
    .post("/api/users")
    .set("Authorization", ownerAuth)
    .send({ username, displayName: username, role, password: "StaffPass123" });
  assert.equal(created.status, 201);
  return bearer((await loginAs(app, username, "StaffPass123")).token);
}

async function paymentMethodIds(app: Express, auth: string): Promise<CashCardIds> {
  const response = await request(app).get("/api/payment-methods").set("Authorization", auth);
  assert.equal(response.status, 200);
  const methods = response.body.methods as Array<{ id: string; kind: string }>;
  const cash = methods.find((method) => method.kind === "cash");
  const card = methods.find((method) => method.kind === "card");
  assert.ok(cash && card);
  return { cash: cash.id, card: card.id };
}

async function createCatalog(app: Express, auth: string) {
  const espresso = await request(app)
    .post("/api/catalog/products")
    .set("Authorization", auth)
    .send({ name: "Espresso", priceMinor: 1500 });
  assert.equal(espresso.status, 201);
  const espressoId = espresso.body.product.id as string;
  const large = await request(app)
    .post(`/api/catalog/products/${espressoId}/variants`)
    .set("Authorization", auth)
    .send({ name: "Large", priceMinor: 2200 });
  assert.equal(large.status, 201);
  const group = await request(app)
    .post("/api/catalog/addon-groups")
    .set("Authorization", auth)
    .send({ name: "Milk" });
  assert.equal(group.status, 201);
  const oat = await request(app)
    .post(`/api/catalog/addon-groups/${group.body.group.id}/addons`)
    .set("Authorization", auth)
    .send({ name: "Oat", priceMinor: 500 });
  assert.equal(oat.status, 201);
  const assigned = await request(app)
    .put(`/api/catalog/products/${espressoId}/addon-groups`)
    .set("Authorization", auth)
    .send({ addonGroupIds: [group.body.group.id] });
  assert.equal(assigned.status, 200);
  const cake = await request(app)
    .post("/api/catalog/products")
    .set("Authorization", auth)
    .send({ name: "Cake", priceMinor: 3000 });
  assert.equal(cake.status, 201);
  return {
    espressoId,
    largeVariantId: large.body.variant.id as string,
    oatAddonId: oat.body.addon.id as string,
    cakeId: cake.body.product.id as string,
  };
}

interface CatalogIds {
  espressoId: string;
  largeVariantId: string;
  oatAddonId: string;
  cakeId: string;
}

async function openOrder(
  app: Express,
  auth: string,
  orderType: "dine_in" | "takeaway" | "delivery",
): Promise<string> {
  const created = await request(app)
    .post("/api/orders")
    .set("Authorization", auth)
    .send({ orderType });
  assert.equal(created.status, 201);
  return created.body.order.id as string;
}

async function addItem(
  app: Express,
  auth: string,
  orderId: string,
  body: Record<string, unknown>,
): Promise<void> {
  const added = await request(app)
    .post(`/api/orders/${orderId}/items`)
    .set("Authorization", auth)
    .send(body);
  assert.equal(added.status, 201);
}

async function payOrder(
  app: Express,
  auth: string,
  orderId: string,
  payments: Array<{ methodId: string; amountMinor: number }>,
): Promise<void> {
  for (const payment of payments) {
    const paid = await request(app)
      .post(`/api/orders/${orderId}/payments`)
      .set("Authorization", auth)
      .send(payment);
    assert.equal(paid.status, 201);
  }
}

function setOrderCompletedAt(
  database: ReturnType<typeof createTestDatabase>,
  orderId: string,
  timestamp: string,
): void {
  database.prepare("UPDATE orders SET completed_at = ? WHERE id = ?").run(timestamp, orderId);
  database
    .prepare("UPDATE order_payments SET created_at = ? WHERE order_id = ?")
    .run(timestamp, orderId);
}

async function seedReportOrders(
  app: Express,
  database: ReturnType<typeof createTestDatabase>,
  auth: string,
  catalog: CatalogIds,
  methods: CashCardIds,
): Promise<void> {
  const orderA = await openOrder(app, auth, "takeaway");
  await addItem(app, auth, orderA, {
    productId: catalog.espressoId,
    variantId: catalog.largeVariantId,
    addons: [{ addonId: catalog.oatAddonId, quantity: 1 }],
  });
  await addItem(app, auth, orderA, { productId: catalog.cakeId, quantity: 2 });
  const discounted = await request(app)
    .patch(`/api/orders/${orderA}`)
    .set("Authorization", auth)
    .send({
      discount: { type: "fixed", amountMinor: 700 },
      charges: [{ name: "Service", type: "fixed", amountMinor: 200, taxable: true }],
    });
  assert.equal(discounted.status, 200);
  await payOrder(app, auth, orderA, [{ methodId: methods.cash, amountMinor: 9020 }]);
  setOrderCompletedAt(database, orderA, "2026-01-10T10:00:00.000Z");
  const refundA = await request(app)
    .post(`/api/orders/${orderA}/refunds`)
    .set("Authorization", auth)
    .send({ methodId: methods.cash, amountMinor: 500, reason: "Quality" });
  assert.equal(refundA.status, 201);

  const orderB = await openOrder(app, auth, "dine_in");
  await addItem(app, auth, orderB, { productId: catalog.cakeId });
  await payOrder(app, auth, orderB, [{ methodId: methods.card, amountMinor: 3300 }]);
  setOrderCompletedAt(database, orderB, "2026-01-11T22:30:00.000Z");

  const orderC = await openOrder(app, auth, "delivery");
  await addItem(app, auth, orderC, { productId: catalog.espressoId, quantity: 2 });
  await payOrder(app, auth, orderC, [
    { methodId: methods.cash, amountMinor: 2000 },
    { methodId: methods.card, amountMinor: 1300 },
  ]);
  setOrderCompletedAt(database, orderC, "2026-01-13T10:00:00.000Z");
  const refundC = await request(app)
    .post(`/api/orders/${orderC}/refunds`)
    .set("Authorization", auth)
    .send({ methodId: methods.card, amountMinor: 300 });
  assert.equal(refundC.status, 201);

  const orderD = await openOrder(app, auth, "takeaway");
  await addItem(app, auth, orderD, { productId: catalog.cakeId });

  const orderE = await openOrder(app, auth, "takeaway");
  await addItem(app, auth, orderE, { productId: catalog.espressoId });
  await payOrder(app, auth, orderE, [{ methodId: methods.cash, amountMinor: 1650 }]);
  setOrderCompletedAt(database, orderE, "2026-01-09T22:00:00.000Z");

  const orderF = await openOrder(app, auth, "takeaway");
  await addItem(app, auth, orderF, { productId: catalog.espressoId });
  await payOrder(app, auth, orderF, [{ methodId: methods.cash, amountMinor: 1650 }]);
  setOrderCompletedAt(database, orderF, "2026-01-09T21:59:59.999Z");

  database
    .prepare("UPDATE order_refunds SET created_at = ? WHERE order_id = ?")
    .run("2026-01-11T09:00:00.000Z", orderA);
  database
    .prepare("UPDATE order_refunds SET created_at = ? WHERE order_id = ?")
    .run("2026-01-13T11:00:00.000Z", orderC);
}

test("reports API enforces permissions and validates date ranges", async () => {
  const ctx = await createReportsContext();
  try {
    const { app, ownerAuth } = ctx;
    assert.equal((await request(app).get("/api/reports/sales")).status, 401);
    assert.equal((await request(app).get("/api/reports/sales/export")).status, 401);

    const managerAuth = await createUser(app, ownerAuth, "manager1", "manager");
    const cashierAuth = await createUser(app, ownerAuth, "cashier1", "cashier");
    const chefAuth = await createUser(app, ownerAuth, "chef1", "chef");

    const managerView = await request(app)
      .get("/api/reports/sales?from=2026-01-10&to=2026-01-12")
      .set("Authorization", managerAuth);
    assert.equal(managerView.status, 200);
    assert.equal(
      (
        await request(app)
          .get("/api/reports/sales/export?from=2026-01-10&to=2026-01-12")
          .set("Authorization", managerAuth)
      ).status,
      200,
    );

    for (const auth of [cashierAuth, chefAuth]) {
      const response = await request(app).get("/api/reports/sales").set("Authorization", auth);
      assert.equal(response.status, 403);
      assert.equal(response.body.error.code, "forbidden");
    }

    const invalidFrom = await request(app)
      .get("/api/reports/sales?from=2026-02-30&to=2026-03-01")
      .set("Authorization", ownerAuth);
    assert.equal(invalidFrom.status, 400);
    assert.equal(invalidFrom.body.error.code, "validation_error");
    assert.ok(
      invalidFrom.body.error.issues.some((issue: { field: string }) => issue.field === "from"),
    );

    const invalidOrder = await request(app)
      .get("/api/reports/sales?from=2026-03-02&to=2026-03-01")
      .set("Authorization", ownerAuth);
    assert.equal(invalidOrder.status, 400);
    assert.ok(
      invalidOrder.body.error.issues.some((issue: { field: string }) => issue.field === "from"),
    );

    const tooLong = await request(app)
      .get("/api/reports/sales?from=2026-01-01&to=2027-01-02")
      .set("Authorization", ownerAuth);
    assert.equal(tooLong.status, 400);
    assert.ok(tooLong.body.error.issues.some((issue: { field: string }) => issue.field === "to"));

    const defaults = await request(app).get("/api/reports/sales").set("Authorization", ownerAuth);
    assert.equal(defaults.status, 200);
    assert.equal(defaults.body.report.timezone, "Africa/Cairo");
    assert.equal(defaults.body.report.currency, "EGP");
    assert.equal(defaults.body.report.byDay.length, 7);
    assert.equal(
      defaults.body.report.from,
      new Date(Date.parse(`${defaults.body.report.to}T00:00:00.000Z`) - 6 * 86_400_000)
        .toISOString()
        .slice(0, 10),
    );
  } finally {
    ctx.cleanup();
  }
});

test("sales report aggregates completed orders, refunds, breakdowns, and CSV export", async () => {
  const ctx = await createReportsContext();
  try {
    const { app, database, ownerAuth } = ctx;
    const settings = await request(app)
      .patch("/api/settings")
      .set("Authorization", ownerAuth)
      .send({ taxEnabled: true, taxRate: 10 });
    assert.equal(settings.status, 200);
    const catalog = await createCatalog(app, ownerAuth);
    const methods = await paymentMethodIds(app, ownerAuth);
    await seedReportOrders(app, database, ownerAuth, catalog, methods);

    const response = await request(app)
      .get("/api/reports/sales?from=2026-01-10&to=2026-01-12")
      .set("Authorization", ownerAuth);
    assert.equal(response.status, 200);
    const report = response.body.report;
    assert.equal(report.from, "2026-01-10");
    assert.equal(report.to, "2026-01-12");
    assert.equal(report.timezone, "Africa/Cairo");
    assert.equal(report.currency, "EGP");
    assert.deepEqual(report.summary, {
      completedOrdersCount: 3,
      itemsSold: 5,
      subtotalMinor: 13200,
      discountsMinor: 700,
      chargesMinor: 200,
      taxMinor: 1270,
      salesMinor: 13970,
      refundsCount: 1,
      refundsMinor: 500,
      netSalesMinor: 13470,
      averageOrderMinor: 4657,
    });
    assert.deepEqual(report.byOrderType, [
      { orderType: "dine_in", ordersCount: 1, itemsSold: 1, salesMinor: 3300 },
      { orderType: "takeaway", ordersCount: 2, itemsSold: 4, salesMinor: 10670 },
      { orderType: "delivery", ordersCount: 0, itemsSold: 0, salesMinor: 0 },
    ]);
    assert.deepEqual(report.byPaymentMethod, [
      {
        methodName: "Cash",
        methodKind: "cash",
        paymentsCount: 2,
        paymentsMinor: 10670,
        refundsCount: 1,
        refundsMinor: 500,
        netMinor: 10170,
      },
      {
        methodName: "Card",
        methodKind: "card",
        paymentsCount: 1,
        paymentsMinor: 3300,
        refundsCount: 0,
        refundsMinor: 0,
        netMinor: 3300,
      },
    ]);
    assert.deepEqual(report.byDay, [
      {
        date: "2026-01-10",
        ordersCount: 2,
        salesMinor: 10670,
        refundsMinor: 0,
        netSalesMinor: 10670,
      },
      {
        date: "2026-01-11",
        ordersCount: 0,
        salesMinor: 0,
        refundsMinor: 500,
        netSalesMinor: -500,
      },
      {
        date: "2026-01-12",
        ordersCount: 1,
        salesMinor: 3300,
        refundsMinor: 0,
        netSalesMinor: 3300,
      },
    ]);
    assert.deepEqual(report.topProducts, [
      { productName: "Cake", variantName: null, quantity: 3, revenueMinor: 9000 },
      { productName: "Espresso", variantName: "Large", quantity: 1, revenueMinor: 2700 },
      { productName: "Espresso", variantName: null, quantity: 1, revenueMinor: 1500 },
    ]);

    const exportResponse = await request(app)
      .get("/api/reports/sales/export?from=2026-01-10&to=2026-01-12")
      .set("Authorization", ownerAuth);
    assert.equal(exportResponse.status, 200);
    assert.equal(exportResponse.body.fileName, "sales-report-2026-01-10-to-2026-01-12.csv");
    const csv = exportResponse.body.csv as string;
    assert.ok(csv.includes("From,2026-01-10"));
    assert.ok(csv.includes("Currency,EGP"));
    assert.ok(csv.includes("Completed orders,3"));
    assert.ok(csv.includes("Sales,139.70"));
    assert.ok(csv.includes("Refunds,5.00"));
    assert.ok(csv.includes("Net sales,134.70"));
    assert.ok(csv.includes("Average order,46.57"));
    assert.ok(csv.includes("2026-01-11,0,0.00,5.00,-5.00"));
    assert.ok(csv.includes("Cake,,3,90.00"));
    assert.ok(csv.includes("Espresso,Large,1,27.00"));

    const nextDay = await request(app)
      .get("/api/reports/sales?from=2026-01-13&to=2026-01-13")
      .set("Authorization", ownerAuth);
    assert.equal(nextDay.status, 200);
    assert.equal(nextDay.body.report.summary.completedOrdersCount, 1);
    assert.equal(nextDay.body.report.summary.salesMinor, 3300);
    assert.equal(nextDay.body.report.summary.refundsMinor, 300);
    assert.equal(nextDay.body.report.summary.netSalesMinor, 3000);
    assert.deepEqual(nextDay.body.report.topProducts, [
      { productName: "Espresso", variantName: null, quantity: 2, revenueMinor: 3000 },
    ]);

    const beforeRange = await request(app)
      .get("/api/reports/sales?from=2026-01-09&to=2026-01-09")
      .set("Authorization", ownerAuth);
    assert.equal(beforeRange.status, 200);
    assert.equal(beforeRange.body.report.summary.completedOrdersCount, 1);
    assert.equal(beforeRange.body.report.summary.salesMinor, 1650);
  } finally {
    ctx.cleanup();
  }
});
