import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { Express } from "express";
import request from "supertest";
import { createPosApp } from "../main/server";
import { loginAs, setupAndLogin, TEST_JWT_SECRET } from "./helpers/auth-fixtures";
import { createStaticFixture, createTestDatabase } from "./helpers/fixtures";

interface CatalogSeed {
  productId: string;
  largeVariantId: string;
  archivedVariantId: string;
  groupId: string;
  oatId: string;
  inactiveAddonId: string;
}

interface OrderTestContext {
  app: Express;
  ownerId: string;
  ownerAuth: string;
  seed: CatalogSeed;
  cleanup(): void;
}

function bearer(token: string): string {
  return `Bearer ${token}`;
}

async function createCatalogSeed(app: Express, auth: string): Promise<CatalogSeed> {
  const product = await request(app)
    .post("/api/catalog/products")
    .set("Authorization", auth)
    .send({ name: "Espresso", description: "Coffee", priceMinor: 1500 });
  assert.equal(product.status, 201);
  const productId = product.body.product.id as string;

  const large = await request(app)
    .post(`/api/catalog/products/${productId}/variants`)
    .set("Authorization", auth)
    .send({ name: "Large", priceMinor: 2200 });
  assert.equal(large.status, 201);
  const archived = await request(app)
    .post(`/api/catalog/products/${productId}/variants`)
    .set("Authorization", auth)
    .send({ name: "Archived", priceMinor: 2500 });
  assert.equal(archived.status, 201);
  assert.equal(
    (
      await request(app)
        .patch(`/api/catalog/products/${productId}/variants/${archived.body.variant.id}`)
        .set("Authorization", auth)
        .send({ active: false })
    ).status,
    200,
  );

  const group = await request(app)
    .post("/api/catalog/addon-groups")
    .set("Authorization", auth)
    .send({ name: "Milk" });
  assert.equal(group.status, 201);
  const groupId = group.body.group.id as string;

  const oat = await request(app)
    .post(`/api/catalog/addon-groups/${groupId}/addons`)
    .set("Authorization", auth)
    .send({ name: "Oat", priceMinor: 500 });
  assert.equal(oat.status, 201);
  const inactiveAddon = await request(app)
    .post(`/api/catalog/addon-groups/${groupId}/addons`)
    .set("Authorization", auth)
    .send({ name: "Inactive", priceMinor: 400 });
  assert.equal(inactiveAddon.status, 201);
  assert.equal(
    (
      await request(app)
        .patch(`/api/catalog/addon-groups/${groupId}/addons/${inactiveAddon.body.addon.id}`)
        .set("Authorization", auth)
        .send({ active: false })
    ).status,
    200,
  );

  assert.equal(
    (
      await request(app)
        .put(`/api/catalog/products/${productId}/addon-groups`)
        .set("Authorization", auth)
        .send({ addonGroupIds: [groupId] })
    ).status,
    200,
  );

  return {
    productId,
    largeVariantId: large.body.variant.id as string,
    archivedVariantId: archived.body.variant.id as string,
    groupId,
    oatId: oat.body.addon.id as string,
    inactiveAddonId: inactiveAddon.body.addon.id as string,
  };
}

async function createOrderTestContext(): Promise<OrderTestContext> {
  const staticDir = createStaticFixture();
  const database = createTestDatabase();
  const mediaDir = path.join(staticDir, "media");
  const app = createPosApp({
    staticDir,
    mediaDir,
    database,
    jwtSecret: TEST_JWT_SECRET,
    version: "1.0.0",
  });
  const ownerSession = await setupAndLogin(app);
  const ownerAuth = bearer(ownerSession.token);
  const settings = await request(app)
    .patch("/api/settings")
    .set("Authorization", ownerAuth)
    .send({ taxEnabled: true, taxRate: 14 });
  assert.equal(settings.status, 200);
  const seed = await createCatalogSeed(app, ownerAuth);

  return {
    app,
    ownerId: ownerSession.user.id,
    ownerAuth,
    seed,
    cleanup() {
      database.close();
      fs.rmSync(staticDir, { recursive: true, force: true });
    },
  };
}

test("orders price from catalog snapshots, recalculate discounts/charges, and reject tampered prices", async () => {
  const ctx = await createOrderTestContext();
  try {
    const { app, ownerAuth, ownerId, seed } = ctx;

    const created = await request(app)
      .post("/api/orders")
      .set("Authorization", ownerAuth)
      .send({ orderType: "dine_in", notes: "Table 1" });
    assert.equal(created.status, 201);
    let order = created.body.order;
    assert.equal(order.orderNumber, 1);
    assert.equal(order.status, "open");
    assert.equal(order.notes, "Table 1");
    assert.equal(order.taxRateBasisPoints, 1400);
    assert.equal(order.discount, null);
    assert.deepEqual(order.charges, []);
    assert.deepEqual(order.items, []);
    assert.equal(order.subtotalMinor, 0);
    assert.equal(order.totalMinor, 0);
    assert.equal(order.statusHistory.length, 1);
    assert.equal(order.statusHistory[0].fromStatus, null);
    assert.equal(order.statusHistory[0].toStatus, "open");
    assert.equal(order.statusHistory[0].changedByUserId, ownerId);

    const tamperedCreate = await request(app)
      .post("/api/orders")
      .set("Authorization", ownerAuth)
      .send({ orderType: "takeaway", totalMinor: 1 });
    assert.equal(tamperedCreate.status, 400);
    assert.equal(tamperedCreate.body.error.code, "validation_error");
    assert.equal(tamperedCreate.body.error.issues[0].field, "totalMinor");

    for (const field of ["unitPriceMinor", "priceMinor", "lineTotalMinor"]) {
      const tamperedItem = await request(app)
        .post(`/api/orders/${order.id}/items`)
        .set("Authorization", ownerAuth)
        .send({ productId: seed.productId, quantity: 1, [field]: 1 });
      assert.equal(tamperedItem.status, 400, field);
      assert.equal(tamperedItem.body.error.code, "validation_error");
      assert.ok(
        tamperedItem.body.error.issues.some((issue: { field: string }) => issue.field === field),
      );
    }
    assert.equal(
      (await request(app).get(`/api/orders/${order.id}`).set("Authorization", ownerAuth)).body.order
        .items.length,
      0,
    );

    const addedItem = await request(app)
      .post(`/api/orders/${order.id}/items`)
      .set("Authorization", ownerAuth)
      .send({
        productId: seed.productId,
        quantity: 2,
        addons: [{ addonId: seed.oatId, quantity: 2 }],
        notes: "hot",
      });
    assert.equal(addedItem.status, 201);
    order = addedItem.body.order;
    assert.equal(order.items.length, 1);
    const firstItem = order.items[0];
    assert.equal(firstItem.productName, "Espresso");
    assert.equal(firstItem.unitPriceMinor, 1500);
    assert.equal(firstItem.quantity, 2);
    assert.equal(firstItem.notes, "hot");
    assert.equal(firstItem.addons[0].addonName, "Oat");
    assert.equal(firstItem.addons[0].addonId, seed.oatId);
    assert.equal(firstItem.addons[0].priceMinor, 500);
    assert.equal(firstItem.addons[0].quantity, 2);
    assert.equal(firstItem.lineSubtotalMinor, 5000);
    assert.equal(order.subtotalMinor, 5000);
    assert.equal(order.taxMinor, 700);
    assert.equal(order.totalMinor, 5700);

    const addedVariant = await request(app)
      .post(`/api/orders/${order.id}/items`)
      .set("Authorization", ownerAuth)
      .send({ productId: seed.productId, variantId: seed.largeVariantId, quantity: 1 });
    assert.equal(addedVariant.status, 201);
    order = addedVariant.body.order;
    assert.equal(order.items.length, 2);
    const variantItem = order.items[1];
    assert.equal(variantItem.variantName, "Large");
    assert.equal(variantItem.unitPriceMinor, 2200);
    assert.equal(variantItem.lineSubtotalMinor, 2200);
    assert.equal(order.subtotalMinor, 7200);
    assert.equal(order.taxMinor, 1008);
    assert.equal(order.totalMinor, 8208);

    const invalidItems = [
      [{ productId: seed.productId, variantId: seed.archivedVariantId }, "variantId"],
      [{ productId: seed.productId, variantId: "missing" }, "variantId"],
      [{ productId: "missing", quantity: 1 }, "productId"],
      [{ productId: seed.productId, addons: [{ addonId: seed.inactiveAddonId }] }, "addons"],
      [{ productId: seed.productId, addons: [{ addonId: "missing" }] }, "addons"],
      [{ productId: seed.productId, quantity: 0 }, "quantity"],
      [{ productId: seed.productId, quantity: 1000 }, "quantity"],
    ] as const;
    for (const [payload, field] of invalidItems) {
      const response = await request(app)
        .post(`/api/orders/${order.id}/items`)
        .set("Authorization", ownerAuth)
        .send(payload);
      assert.equal(response.status, 400, JSON.stringify(payload));
      assert.equal(response.body.error.code, "validation_error");
      assert.ok(
        response.body.error.issues.some((issue: { field: string }) => issue.field === field),
        field,
      );
    }

    const tamperedPatch = await request(app)
      .patch(`/api/orders/${order.id}`)
      .set("Authorization", ownerAuth)
      .send({ totalMinor: 1, discount: { type: "percent", basisPoints: 1000 } });
    assert.equal(tamperedPatch.status, 400);
    assert.equal(tamperedPatch.body.error.issues[0].field, "totalMinor");
    const unchanged = await request(app)
      .get(`/api/orders/${order.id}`)
      .set("Authorization", ownerAuth);
    assert.equal(unchanged.body.order.discount, null);
    assert.equal(unchanged.body.order.totalMinor, 8208);

    const discounted = await request(app)
      .patch(`/api/orders/${order.id}`)
      .set("Authorization", ownerAuth)
      .send({
        discount: { type: "percent", basisPoints: 1000 },
        charges: [
          { name: "Service", type: "percent", basisPoints: 500, taxable: true },
          { name: "Delivery", type: "fixed", amountMinor: 300, taxable: false },
        ],
      });
    assert.equal(discounted.status, 200);
    order = discounted.body.order;
    assert.deepEqual(order.discount, { type: "percent", basisPoints: 1000 });
    assert.equal(order.subtotalMinor, 7200);
    assert.equal(order.discountMinor, 720);
    assert.equal(order.discountedSubtotalMinor, 6480);
    assert.equal(order.charges.length, 2);
    assert.equal(order.charges[0].amountMinor, 324);
    assert.equal(order.charges[1].amountMinor, 300);
    assert.equal(order.chargesTotalMinor, 624);
    assert.equal(order.taxMinor, 953);
    assert.equal(order.totalMinor, 8057);

    const clearedDiscount = await request(app)
      .patch(`/api/orders/${order.id}`)
      .set("Authorization", ownerAuth)
      .send({ discount: null });
    assert.equal(clearedDiscount.status, 200);
    order = clearedDiscount.body.order;
    assert.equal(order.discount, null);
    assert.equal(order.discountMinor, 0);
    assert.equal(order.discountedSubtotalMinor, 7200);
    assert.equal(order.charges[0].amountMinor, 360);
    assert.equal(order.charges[1].amountMinor, 300);
    assert.equal(order.chargesTotalMinor, 660);
    assert.equal(order.taxMinor, 1058);
    assert.equal(order.totalMinor, 8918);

    const updatedItem = await request(app)
      .patch(`/api/orders/${order.id}/items/${firstItem.id}`)
      .set("Authorization", ownerAuth)
      .send({ quantity: 3, addons: [{ addonId: seed.oatId, quantity: 1 }] });
    assert.equal(updatedItem.status, 200);
    order = updatedItem.body.order;
    const updatedFirst = order.items.find((item: { id: string }) => item.id === firstItem.id);
    assert.equal(updatedFirst.quantity, 3);
    assert.equal(updatedFirst.lineSubtotalMinor, 6000);
    assert.equal(order.subtotalMinor, 8200);
    assert.equal(order.chargesTotalMinor, 710);
    assert.equal(order.taxMinor, 1205);
    assert.equal(order.totalMinor, 10115);

    const tamperedItemPatch = await request(app)
      .patch(`/api/orders/${order.id}/items/${firstItem.id}`)
      .set("Authorization", ownerAuth)
      .send({ unitPriceMinor: 1 });
    assert.equal(tamperedItemPatch.status, 400);
    assert.equal(tamperedItemPatch.body.error.issues[0].field, "unitPriceMinor");

    const removedVariant = await request(app)
      .delete(`/api/orders/${order.id}/items/${variantItem.id}`)
      .set("Authorization", ownerAuth);
    assert.equal(removedVariant.status, 200);
    order = removedVariant.body.order;
    assert.equal(order.items.length, 1);
    assert.equal(order.subtotalMinor, 6000);
    assert.equal(order.chargesTotalMinor, 600);
    assert.equal(order.taxMinor, 882);
    assert.equal(order.totalMinor, 7482);
    assert.equal(
      (
        await request(app)
          .delete(`/api/orders/${order.id}/items/${variantItem.id}`)
          .set("Authorization", ownerAuth)
      ).status,
      404,
    );

    assert.equal(
      (
        await request(app)
          .patch(`/api/catalog/products/${seed.productId}`)
          .set("Authorization", ownerAuth)
          .send({ priceMinor: 9999 })
      ).status,
      200,
    );
    const afterCatalogPriceChange = await request(app)
      .get(`/api/orders/${order.id}`)
      .set("Authorization", ownerAuth);
    assert.equal(afterCatalogPriceChange.body.order.items[0].unitPriceMinor, 1500);
    assert.equal(afterCatalogPriceChange.body.order.totalMinor, 7482);

    const addedAtNewPrice = await request(app)
      .post(`/api/orders/${order.id}/items`)
      .set("Authorization", ownerAuth)
      .send({ productId: seed.productId, quantity: 1 });
    assert.equal(addedAtNewPrice.status, 201);
    order = addedAtNewPrice.body.order;
    const newestItem = order.items[1];
    assert.equal(newestItem.unitPriceMinor, 9999);
    assert.equal(order.subtotalMinor, 15999);
    assert.equal(order.chargesTotalMinor, 1100);
    assert.equal(order.taxMinor, 2352);
    assert.equal(order.totalMinor, 19451);
  } finally {
    ctx.cleanup();
  }
});

test("order lifecycle, edit guards, filters, and tax snapshot behave deterministically", async () => {
  const ctx = await createOrderTestContext();
  try {
    const { app, ownerAuth } = ctx;

    const created = await request(app)
      .post("/api/orders")
      .set("Authorization", ownerAuth)
      .send({ orderType: "dine_in" });
    assert.equal(created.status, 201);
    let order = created.body.order;
    const addItem = await request(app)
      .post(`/api/orders/${order.id}/items`)
      .set("Authorization", ownerAuth)
      .send({ productId: ctx.seed.productId, quantity: 1 });
    assert.equal(addItem.status, 201);
    order = addItem.body.order;
    assert.equal(order.totalMinor, 1710);
    const itemId = order.items[0].id as string;

    const held = await request(app)
      .post(`/api/orders/${order.id}/hold`)
      .set("Authorization", ownerAuth);
    assert.equal(held.status, 200);
    order = held.body.order;
    assert.equal(order.status, "held");
    assert.equal(typeof order.heldAt, "string");
    assert.deepEqual(
      order.statusHistory.map((event: { fromStatus: string | null; toStatus: string }) => [
        event.fromStatus,
        event.toStatus,
      ]),
      [
        [null, "open"],
        ["open", "held"],
      ],
    );
    assert.equal(order.statusHistory.at(-1).changedByUserId, ctx.ownerId);

    for (const response of [
      await request(app)
        .patch(`/api/orders/${order.id}`)
        .set("Authorization", ownerAuth)
        .send({ notes: "blocked" }),
      await request(app)
        .post(`/api/orders/${order.id}/items`)
        .set("Authorization", ownerAuth)
        .send({ productId: ctx.seed.productId }),
      await request(app)
        .patch(`/api/orders/${order.id}/items/${itemId}`)
        .set("Authorization", ownerAuth)
        .send({ quantity: 2 }),
      await request(app)
        .delete(`/api/orders/${order.id}/items/${itemId}`)
        .set("Authorization", ownerAuth),
    ]) {
      assert.equal(response.status, 409);
      assert.equal(response.body.error.code, "order_not_editable");
    }
    const holdAgain = await request(app)
      .post(`/api/orders/${order.id}/hold`)
      .set("Authorization", ownerAuth);
    assert.equal(holdAgain.status, 409);
    assert.equal(holdAgain.body.error.code, "invalid_order_state");

    const resumed = await request(app)
      .post(`/api/orders/${order.id}/resume`)
      .set("Authorization", ownerAuth);
    assert.equal(resumed.status, 200);
    order = resumed.body.order;
    assert.equal(order.status, "open");
    assert.equal(order.heldAt, null);
    assert.deepEqual(
      order.statusHistory.map((event: { fromStatus: string | null; toStatus: string }) => [
        event.fromStatus,
        event.toStatus,
      ]),
      [
        [null, "open"],
        ["open", "held"],
        ["held", "open"],
      ],
    );

    const renamed = await request(app)
      .patch(`/api/orders/${order.id}`)
      .set("Authorization", ownerAuth)
      .send({ notes: "Window table" });
    assert.equal(renamed.status, 200);
    assert.equal(renamed.body.order.notes, "Window table");

    const cancelled = await request(app)
      .post(`/api/orders/${order.id}/cancel`)
      .set("Authorization", ownerAuth)
      .send({ reason: "Customer left" });
    assert.equal(cancelled.status, 200);
    order = cancelled.body.order;
    assert.equal(order.status, "cancelled");
    assert.equal(typeof order.cancelledAt, "string");
    assert.equal(order.statusHistory.at(-1).fromStatus, "open");
    assert.equal(order.statusHistory.at(-1).toStatus, "cancelled");
    assert.equal(order.statusHistory.at(-1).note, "Customer left");

    for (const response of [
      await request(app)
        .patch(`/api/orders/${order.id}`)
        .set("Authorization", ownerAuth)
        .send({ notes: "late" }),
      await request(app)
        .post(`/api/orders/${order.id}/cancel`)
        .set("Authorization", ownerAuth)
        .send({}),
      await request(app).post(`/api/orders/${order.id}/resume`).set("Authorization", ownerAuth),
      await request(app).post(`/api/orders/${order.id}/hold`).set("Authorization", ownerAuth),
    ]) {
      assert.equal(response.status, 409);
      assert.ok(["order_not_editable", "invalid_order_state"].includes(response.body.error.code));
    }
    assert.equal(
      (await request(app).post(`/api/orders/${order.id}/resume`).set("Authorization", ownerAuth))
        .body.error.code,
      "invalid_order_state",
    );

    const second = await request(app)
      .post("/api/orders")
      .set("Authorization", ownerAuth)
      .send({ orderType: "takeaway" });
    const secondHeld = await request(app)
      .post(`/api/orders/${second.body.order.id}/hold`)
      .set("Authorization", ownerAuth);
    assert.equal(secondHeld.status, 200);
    const secondCancelled = await request(app)
      .post(`/api/orders/${second.body.order.id}/cancel`)
      .set("Authorization", ownerAuth)
      .send({});
    assert.equal(secondCancelled.status, 200);
    assert.equal(secondCancelled.body.order.status, "cancelled");
    assert.equal(secondCancelled.body.order.statusHistory.at(-1).fromStatus, "held");
    assert.equal(secondCancelled.body.order.statusHistory.at(-1).toStatus, "cancelled");

    const third = await request(app)
      .post("/api/orders")
      .set("Authorization", ownerAuth)
      .send({ orderType: "delivery" });
    const thirdHeld = await request(app)
      .post(`/api/orders/${third.body.order.id}/hold`)
      .set("Authorization", ownerAuth);
    assert.equal(thirdHeld.status, 200);

    const fourth = await request(app)
      .post("/api/orders")
      .set("Authorization", ownerAuth)
      .send({ orderType: "takeaway" });
    assert.equal(fourth.body.order.orderNumber, 4);
    assert.equal(fourth.body.order.taxRateBasisPoints, 1400);
    const fourthItem = await request(app)
      .post(`/api/orders/${fourth.body.order.id}/items`)
      .set("Authorization", ownerAuth)
      .send({ productId: ctx.seed.productId, quantity: 1 });
    assert.equal(fourthItem.status, 201);
    assert.equal(fourthItem.body.order.totalMinor, 1710);

    const all = await request(app).get("/api/orders").set("Authorization", ownerAuth);
    assert.equal(all.status, 200);
    assert.deepEqual(
      all.body.orders.map((summary: { orderNumber: number }) => summary.orderNumber),
      [4, 3, 2, 1],
    );
    assert.equal("items" in all.body.orders[0], false);
    assert.equal(all.body.orders[0].itemCount, 1);
    assert.equal(
      (await request(app).get("/api/orders?status=held").set("Authorization", ownerAuth)).body
        .orders[0].orderNumber,
      3,
    );
    assert.equal(
      (await request(app).get("/api/orders?orderType=delivery").set("Authorization", ownerAuth))
        .body.orders[0].orderNumber,
      3,
    );
    assert.equal(
      (
        await request(app)
          .get("/api/orders?status=open&orderType=takeaway")
          .set("Authorization", ownerAuth)
      ).body.orders[0].orderNumber,
      4,
    );
    const badFilter = await request(app)
      .get("/api/orders?status=paid")
      .set("Authorization", ownerAuth);
    assert.equal(badFilter.status, 400);
    assert.equal(badFilter.body.error.code, "validation_error");

    assert.equal(
      (
        await request(app)
          .patch("/api/settings")
          .set("Authorization", ownerAuth)
          .send({ taxRate: 20 })
      ).status,
      200,
    );
    const unchangedOrder = await request(app)
      .get(`/api/orders/${fourth.body.order.id}`)
      .set("Authorization", ownerAuth);
    assert.equal(unchangedOrder.body.order.taxRateBasisPoints, 1400);
    assert.equal(unchangedOrder.body.order.totalMinor, 1710);
    const fourthSecondItem = await request(app)
      .post(`/api/orders/${fourth.body.order.id}/items`)
      .set("Authorization", ownerAuth)
      .send({ productId: ctx.seed.productId, quantity: 1 });
    assert.equal(fourthSecondItem.body.order.taxRateBasisPoints, 1400);
    assert.equal(fourthSecondItem.body.order.subtotalMinor, 3000);
    assert.equal(fourthSecondItem.body.order.taxMinor, 420);
    assert.equal(fourthSecondItem.body.order.totalMinor, 3420);

    const fifth = await request(app)
      .post("/api/orders")
      .set("Authorization", ownerAuth)
      .send({ orderType: "dine_in" });
    assert.equal(fifth.body.order.taxRateBasisPoints, 2000);
    const fifthItem = await request(app)
      .post(`/api/orders/${fifth.body.order.id}/items`)
      .set("Authorization", ownerAuth)
      .send({ productId: ctx.seed.productId, quantity: 1 });
    assert.equal(fifthItem.body.order.taxMinor, 300);
    assert.equal(fifthItem.body.order.totalMinor, 1800);
  } finally {
    ctx.cleanup();
  }
});

test("order permissions separate view from manage and mutations are audited", async () => {
  const ctx = await createOrderTestContext();
  try {
    const { app, ownerAuth } = ctx;

    for (const [username, role, password] of [
      ["cashier1", "cashier", "CashierPass1"],
      ["chef1", "chef", "ChefPass123"],
    ] as const) {
      const created = await request(app)
        .post("/api/users")
        .set("Authorization", ownerAuth)
        .send({ username, displayName: username, role, password });
      assert.equal(created.status, 201);
    }
    const cashierSession = await loginAs(app, "cashier1", "CashierPass1");
    const chefSession = await loginAs(app, "chef1", "ChefPass123");
    const cashierAuth = bearer(cashierSession.token);
    const chefAuth = bearer(chefSession.token);

    assert.equal((await request(app).get("/api/orders")).status, 401);

    const created = await request(app)
      .post("/api/orders")
      .set("Authorization", cashierAuth)
      .send({ orderType: "takeaway", notes: "Cashier order" });
    assert.equal(created.status, 201);
    const orderId = created.body.order.id as string;
    const added = await request(app)
      .post(`/api/orders/${orderId}/items`)
      .set("Authorization", cashierAuth)
      .send({ productId: ctx.seed.productId });
    assert.equal(added.status, 201);
    const itemId = added.body.order.items[0].id as string;

    assert.equal(
      (await request(app).get("/api/orders").set("Authorization", chefAuth)).status,
      200,
    );
    assert.equal(
      (await request(app).get(`/api/orders/${orderId}`).set("Authorization", chefAuth)).status,
      200,
    );
    const forbiddenChefRequests = [
      request(app)
        .post("/api/orders")
        .set("Authorization", chefAuth)
        .send({ orderType: "takeaway" }),
      request(app)
        .post(`/api/orders/${orderId}/items`)
        .set("Authorization", chefAuth)
        .send({ productId: ctx.seed.productId }),
      request(app)
        .patch(`/api/orders/${orderId}`)
        .set("Authorization", chefAuth)
        .send({ notes: "Chef edit" }),
      request(app).post(`/api/orders/${orderId}/hold`).set("Authorization", chefAuth),
      request(app).delete(`/api/orders/${orderId}/items/${itemId}`).set("Authorization", chefAuth),
    ];
    for (const pending of forbiddenChefRequests) {
      const response = await pending;
      assert.equal(response.status, 403);
      assert.equal(response.body.error.code, "forbidden");
    }

    const cancelled = await request(app)
      .post(`/api/orders/${orderId}/cancel`)
      .set("Authorization", cashierAuth)
      .send({ reason: "Walk-in left" });
    assert.equal(cancelled.status, 200);

    const audit = await request(app).get("/api/audit?limit=100").set("Authorization", ownerAuth);
    assert.equal(audit.status, 200);
    const actions = audit.body.events.map((event: { action: string }) => event.action);
    for (const action of ["order.created", "order.item_added", "order.cancelled"]) {
      assert.ok(actions.includes(action), action);
    }
    const itemEvent = audit.body.events.find(
      (event: { action: string; entityId: string }) =>
        event.action === "order.item_added" && event.entityId === orderId,
    );
    assert.equal(itemEvent.actor.username, "cashier1");
    assert.equal(itemEvent.metadata.orderNumber, 1);
    assert.equal(itemEvent.metadata.productId, ctx.seed.productId);
  } finally {
    ctx.cleanup();
  }
});
