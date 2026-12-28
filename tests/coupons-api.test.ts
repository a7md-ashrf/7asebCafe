import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { Express } from "express";
import request from "supertest";
import { createPosApp } from "../main/server";
import { loginAs, setupAndLogin, TEST_JWT_SECRET } from "./helpers/auth-fixtures";
import { createStaticFixture, createTestDatabase } from "./helpers/fixtures";

interface CouponsContext {
  app: Express;
  ownerAuth: string;
  productId: string;
  cleanup(): void;
}

function bearer(token: string): string {
  return `Bearer ${token}`;
}

async function createCouponsContext(): Promise<CouponsContext> {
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
  const ownerAuth = bearer(owner.token);
  const product = await request(app)
    .post("/api/catalog/products")
    .set("Authorization", ownerAuth)
    .send({ name: "Coffee", priceMinor: 1000 });
  assert.equal(product.status, 201);
  return {
    app,
    ownerAuth,
    productId: product.body.product.id as string,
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

async function createOrderWithTotal(
  app: Express,
  auth: string,
  productId: string,
  quantity: number,
): Promise<{ id: string; totalMinor: number }> {
  const created = await request(app)
    .post("/api/orders")
    .set("Authorization", auth)
    .send({ orderType: "takeaway" });
  assert.equal(created.status, 201);
  const added = await request(app)
    .post(`/api/orders/${created.body.order.id}/items`)
    .set("Authorization", auth)
    .send({ productId, quantity });
  assert.equal(added.status, 201);
  return { id: created.body.order.id as string, totalMinor: added.body.order.totalMinor };
}

async function createCoupon(
  app: Express,
  auth: string,
  payload: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const response = await request(app).post("/api/coupons").set("Authorization", auth).send(payload);
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body.coupon;
}

test("coupon CRUD validates payloads, permissions, uniqueness, and audit events", async () => {
  const ctx = await createCouponsContext();
  try {
    const { app, ownerAuth } = ctx;
    assert.equal((await request(app).get("/api/coupons")).status, 401);

    const managerAuth = await createUser(app, ownerAuth, "manager1", "manager");
    const cashierAuth = await createUser(app, ownerAuth, "cashier1", "cashier");
    const serverAuth = await createUser(app, ownerAuth, "server1", "server");

    for (const auth of [cashierAuth, serverAuth]) {
      assert.equal((await request(app).get("/api/coupons").set("Authorization", auth)).status, 200);
    }
    const forbidden = await request(app)
      .post("/api/coupons")
      .set("Authorization", cashierAuth)
      .send({ code: "CASH", adjustment: { type: "fixed", amountMinor: 100 } });
    assert.equal(forbidden.status, 403);
    assert.equal(forbidden.body.error.code, "forbidden");

    const invalid = await request(app)
      .post("/api/coupons")
      .set("Authorization", managerAuth)
      .send({
        code: "x",
        adjustment: { type: "fixed", amountMinor: 0 },
        uses: 3,
      });
    assert.equal(invalid.status, 400);
    const invalidFields = invalid.body.error.issues.map((issue: { field: string }) => issue.field);
    assert.ok(invalidFields.includes("code"));
    assert.ok(invalidFields.includes("adjustment.amountMinor"));
    assert.ok(invalidFields.includes("uses"));

    const fixed = await createCoupon(app, managerAuth, {
      code: " save10 ",
      adjustment: { type: "fixed", amountMinor: 1000 },
      minSubtotalMinor: 2000,
      maxUses: 3,
    });
    assert.equal(fixed.code, "SAVE10");
    assert.deepEqual(fixed.adjustment, { type: "fixed", amountMinor: 1000 });
    assert.equal(fixed.minSubtotalMinor, 2000);
    assert.equal(fixed.maxUses, 3);
    assert.equal(fixed.active, true);
    assert.equal(fixed.uses, 0);
    const fixedId = fixed.id as string;

    const duplicate = await request(app)
      .post("/api/coupons")
      .set("Authorization", ownerAuth)
      .send({ code: "save10", adjustment: { type: "percent", basisPoints: 500 } });
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.body.error.code, "coupon_code_taken");

    const percent = await createCoupon(app, ownerAuth, {
      code: "vip20",
      adjustment: { type: "percent", basisPoints: 2000 },
      active: false,
    });
    assert.deepEqual(percent.adjustment, { type: "percent", basisPoints: 2000 });
    assert.equal(percent.minSubtotalMinor, 0);
    assert.equal(percent.maxUses, null);
    assert.equal(percent.active, false);

    const updated = await request(app)
      .put(`/api/coupons/${fixedId}`)
      .set("Authorization", ownerAuth)
      .send({
        code: "save15",
        adjustment: { type: "percent", basisPoints: 1500 },
        minSubtotalMinor: 1000,
        maxUses: 5,
        active: true,
      });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.coupon.code, "SAVE15");
    assert.deepEqual(updated.body.coupon.adjustment, { type: "percent", basisPoints: 1500 });
    assert.equal(updated.body.coupon.minSubtotalMinor, 1000);
    assert.equal(updated.body.coupon.maxUses, 5);

    const conflict = await request(app)
      .put(`/api/coupons/${fixedId}`)
      .set("Authorization", ownerAuth)
      .send({ code: "VIP20", adjustment: { type: "fixed", amountMinor: 100 } });
    assert.equal(conflict.status, 409);
    assert.equal(conflict.body.error.code, "coupon_code_taken");
    assert.equal(
      (
        await request(app)
          .put("/api/coupons/missing")
          .set("Authorization", ownerAuth)
          .send({ code: "NOPE", adjustment: { type: "fixed", amountMinor: 100 } })
      ).status,
      404,
    );

    const list = await request(app).get("/api/coupons").set("Authorization", serverAuth);
    assert.deepEqual(
      list.body.coupons.map((coupon: { code: string }) => coupon.code),
      ["SAVE15", "VIP20"],
    );

    assert.equal(
      (await request(app).delete(`/api/coupons/${fixedId}`).set("Authorization", ownerAuth)).status,
      200,
    );
    assert.equal(
      (await request(app).delete(`/api/coupons/${fixedId}`).set("Authorization", ownerAuth)).body
        .error.code,
      "coupon_not_found",
    );

    const audit = await request(app).get("/api/audit?limit=100").set("Authorization", ownerAuth);
    const actions = audit.body.events.map((event: { action: string }) => event.action);
    for (const action of ["coupon.created", "coupon.updated", "coupon.deleted"]) {
      assert.ok(actions.includes(action), action);
    }
  } finally {
    ctx.cleanup();
  }
});

test("order coupons apply as discounts, enforce limits/conflicts, and preserve snapshots", async () => {
  const ctx = await createCouponsContext();
  try {
    const { app, ownerAuth, productId } = ctx;
    const cashierAuth = await createUser(app, ownerAuth, "cashier1", "cashier");

    await createCoupon(app, ownerAuth, {
      code: "SAVE10",
      adjustment: { type: "fixed", amountMinor: 1000 },
      minSubtotalMinor: 2000,
      maxUses: 1,
    });
    await createCoupon(app, ownerAuth, {
      code: "PCT10",
      adjustment: { type: "percent", basisPoints: 1000 },
    });
    await createCoupon(app, ownerAuth, {
      code: "MIN50",
      adjustment: { type: "fixed", amountMinor: 500 },
      minSubtotalMinor: 5000,
    });
    await createCoupon(app, ownerAuth, {
      code: "OFF",
      adjustment: { type: "fixed", amountMinor: 500 },
      active: false,
    });

    const order = await createOrderWithTotal(app, cashierAuth, productId, 3);
    assert.equal(order.totalMinor, 3000);

    for (const [payload, status, code] of [
      [{ code: "MISSING" }, 409, "coupon_unavailable"],
      [{ code: "OFF" }, 409, "coupon_unavailable"],
      [{ code: "MIN50" }, 409, "coupon_min_subtotal"],
      [{ code: "SAVE10", extra: true }, 400, "validation_error"],
    ] as const) {
      const response = await request(app)
        .post(`/api/orders/${order.id}/coupon`)
        .set("Authorization", cashierAuth)
        .send(payload);
      assert.equal(response.status, status, JSON.stringify(payload));
      assert.equal(response.body.error.code, code);
    }

    const discounted = await request(app)
      .patch(`/api/orders/${order.id}`)
      .set("Authorization", cashierAuth)
      .send({ discount: { type: "fixed", amountMinor: 300 } });
    assert.equal(discounted.status, 200);
    assert.equal(discounted.body.order.totalMinor, 2700);

    const applied = await request(app)
      .post(`/api/orders/${order.id}/coupon`)
      .set("Authorization", cashierAuth)
      .send({ code: "save10" });
    assert.equal(applied.status, 200);
    const appliedOrder = applied.body.order;
    const saveCoupon = (
      await request(app).get("/api/coupons").set("Authorization", ownerAuth)
    ).body.coupons.find((coupon: { code: string }) => coupon.code === "SAVE10");
    assert.equal(appliedOrder.couponId, saveCoupon.id);
    assert.equal(appliedOrder.couponCode, "SAVE10");
    assert.deepEqual(appliedOrder.discount, { type: "fixed", amountMinor: 1000 });
    assert.equal(appliedOrder.discountMinor, 1000);
    assert.equal(appliedOrder.totalMinor, 2000);
    assert.equal(
      (await request(app).get("/api/coupons").set("Authorization", ownerAuth)).body.coupons.find(
        (coupon: { code: string }) => coupon.code === "SAVE10",
      ).uses,
      1,
    );

    const reapply = await request(app)
      .post(`/api/orders/${order.id}/coupon`)
      .set("Authorization", cashierAuth)
      .send({ code: "SAVE10" });
    assert.equal(reapply.status, 409);
    assert.equal(reapply.body.error.code, "coupon_already_applied");

    const manualConflict = await request(app)
      .patch(`/api/orders/${order.id}`)
      .set("Authorization", cashierAuth)
      .send({ discount: { type: "fixed", amountMinor: 200 } });
    assert.equal(manualConflict.status, 409);
    assert.equal(manualConflict.body.error.code, "coupon_applied");

    const second = await createOrderWithTotal(app, cashierAuth, productId, 2);
    const limitReached = await request(app)
      .post(`/api/orders/${second.id}/coupon`)
      .set("Authorization", cashierAuth)
      .send({ code: "SAVE10" });
    assert.equal(limitReached.status, 409);
    assert.equal(limitReached.body.error.code, "coupon_usage_limit");

    const switched = await request(app)
      .post(`/api/orders/${order.id}/coupon`)
      .set("Authorization", cashierAuth)
      .send({ code: "pct10" });
    assert.equal(switched.status, 200);
    assert.equal(switched.body.order.couponCode, "PCT10");
    assert.deepEqual(switched.body.order.discount, { type: "percent", basisPoints: 1000 });
    assert.equal(switched.body.order.totalMinor, 2700);
    const couponsAfterSwitch = (
      await request(app).get("/api/coupons").set("Authorization", ownerAuth)
    ).body.coupons;
    assert.equal(
      couponsAfterSwitch.find((coupon: { code: string }) => coupon.code === "SAVE10").uses,
      0,
    );
    assert.equal(
      couponsAfterSwitch.find((coupon: { code: string }) => coupon.code === "PCT10").uses,
      1,
    );

    const removed = await request(app)
      .delete(`/api/orders/${order.id}/coupon`)
      .set("Authorization", cashierAuth);
    assert.equal(removed.status, 200);
    assert.equal(removed.body.order.couponId, null);
    assert.equal(removed.body.order.couponCode, null);
    assert.equal(removed.body.order.discount, null);
    assert.equal(removed.body.order.totalMinor, 3000);
    const removeAgain = await request(app)
      .delete(`/api/orders/${order.id}/coupon`)
      .set("Authorization", cashierAuth);
    assert.equal(removeAgain.status, 409);
    assert.equal(removeAgain.body.error.code, "no_coupon_applied");

    const savedOrder = await request(app)
      .post(`/api/orders/${order.id}/coupon`)
      .set("Authorization", cashierAuth)
      .send({ code: "SAVE10" });
    assert.equal(savedOrder.status, 200);
    const saveCouponId = savedOrder.body.order.couponId as string;
    assert.equal(
      (await request(app).delete(`/api/coupons/${saveCouponId}`).set("Authorization", ownerAuth))
        .status,
      200,
    );
    const afterDelete = await request(app)
      .get(`/api/orders/${order.id}`)
      .set("Authorization", cashierAuth);
    assert.equal(afterDelete.body.order.couponId, null);
    assert.equal(afterDelete.body.order.couponCode, "SAVE10");
    assert.equal(afterDelete.body.order.discountMinor, 1000);
    const clearDetached = await request(app)
      .delete(`/api/orders/${order.id}/coupon`)
      .set("Authorization", cashierAuth);
    assert.equal(clearDetached.status, 200);
    assert.equal(clearDetached.body.order.discountMinor, 0);

    const held = await createOrderWithTotal(app, cashierAuth, productId, 1);
    await request(app).post(`/api/orders/${held.id}/hold`).set("Authorization", cashierAuth);
    const heldApply = await request(app)
      .post(`/api/orders/${held.id}/coupon`)
      .set("Authorization", cashierAuth)
      .send({ code: "PCT10" });
    assert.equal(heldApply.status, 409);
    assert.equal(heldApply.body.error.code, "order_not_editable");

    const limitedOrder = await createOrderWithTotal(app, cashierAuth, productId, 3);
    await createCoupon(app, ownerAuth, {
      code: "ONCE",
      adjustment: { type: "fixed", amountMinor: 100 },
      maxUses: 1,
    });
    assert.equal(
      (
        await request(app)
          .post(`/api/orders/${limitedOrder.id}/coupon`)
          .set("Authorization", cashierAuth)
          .send({ code: "ONCE" })
      ).status,
      200,
    );
    const blockedOrder = await createOrderWithTotal(app, cashierAuth, productId, 1);
    assert.equal(
      (
        await request(app)
          .post(`/api/orders/${blockedOrder.id}/coupon`)
          .set("Authorization", cashierAuth)
          .send({ code: "ONCE" })
      ).body.error.code,
      "coupon_usage_limit",
    );
    await request(app)
      .delete(`/api/orders/${limitedOrder.id}/coupon`)
      .set("Authorization", cashierAuth);
    assert.equal(
      (
        await request(app)
          .post(`/api/orders/${blockedOrder.id}/coupon`)
          .set("Authorization", cashierAuth)
          .send({ code: "ONCE" })
      ).status,
      200,
    );

    // Fixed coupons cap at the order subtotal.
    const smallOrder = await createOrderWithTotal(app, cashierAuth, productId, 1);
    await createCoupon(app, ownerAuth, {
      code: "BIG",
      adjustment: { type: "fixed", amountMinor: 5000 },
    });
    const capped = await request(app)
      .post(`/api/orders/${smallOrder.id}/coupon`)
      .set("Authorization", cashierAuth)
      .send({ code: "BIG" });
    assert.equal(capped.status, 200);
    assert.equal(capped.body.order.discountMinor, 1000);
    assert.equal(capped.body.order.totalMinor, 0);

    const audit = await request(app).get("/api/audit?limit=200").set("Authorization", ownerAuth);
    const actions = audit.body.events.map((event: { action: string }) => event.action);
    assert.ok(actions.includes("order.coupon_applied"));
    assert.ok(actions.includes("order.coupon_removed"));
  } finally {
    ctx.cleanup();
  }
});
