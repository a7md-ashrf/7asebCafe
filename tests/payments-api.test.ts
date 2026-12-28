import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { Express } from "express";
import request from "supertest";
import { createPosApp } from "../main/server";
import { loginAs, setupAndLogin, TEST_JWT_SECRET } from "./helpers/auth-fixtures";
import { createStaticFixture, createTestDatabase } from "./helpers/fixtures";

interface PaymentsSeed {
  productId: string;
  cashMethodId: string;
  cardMethodId: string;
}

interface PaymentsContext {
  app: Express;
  ownerId: string;
  ownerAuth: string;
  seed: PaymentsSeed;
  cleanup(): void;
}

function bearer(token: string): string {
  return `Bearer ${token}`;
}

async function createPaymentsContext(): Promise<PaymentsContext> {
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
  const settings = await request(app)
    .patch("/api/settings")
    .set("Authorization", ownerAuth)
    .send({ taxEnabled: true, taxRate: 14 });
  assert.equal(settings.status, 200);

  const methods = await request(app).get("/api/payment-methods").set("Authorization", ownerAuth);
  assert.equal(methods.status, 200);
  const cash = methods.body.methods.find((method: { kind: string }) => method.kind === "cash");
  const card = methods.body.methods.find((method: { kind: string }) => method.kind === "card");
  assert.ok(cash);
  assert.ok(card);

  const product = await request(app)
    .post("/api/catalog/products")
    .set("Authorization", ownerAuth)
    .send({ name: "Tea", priceMinor: 1000 });
  assert.equal(product.status, 201);

  return {
    app,
    ownerId: owner.user.id,
    ownerAuth,
    seed: {
      productId: product.body.product.id as string,
      cashMethodId: cash.id as string,
      cardMethodId: card.id as string,
    },
    cleanup() {
      database.close();
      fs.rmSync(staticDir, { recursive: true, force: true });
    },
  };
}

async function createOrderWithTea(
  app: Express,
  auth: string,
  productId: string,
  quantity = 1,
): Promise<{ id: string; itemId: string; totalMinor: number }> {
  const created = await request(app)
    .post("/api/orders")
    .set("Authorization", auth)
    .send({ orderType: "takeaway" });
  assert.equal(created.status, 201);
  const orderId = created.body.order.id as string;
  const added = await request(app)
    .post(`/api/orders/${orderId}/items`)
    .set("Authorization", auth)
    .send({ productId, quantity });
  assert.equal(added.status, 201);
  return {
    id: orderId,
    itemId: added.body.order.items[0].id as string,
    totalMinor: added.body.order.totalMinor as number,
  };
}

test("cash and card checkout settles orders, tracks change, splits payments, and locks edits", async () => {
  const ctx = await createPaymentsContext();
  try {
    const { app, ownerAuth, ownerId, seed } = ctx;

    const first = await createOrderWithTea(app, ownerAuth, seed.productId, 2);
    assert.equal(first.totalMinor, 2280);

    const tampered = await request(app)
      .post(`/api/orders/${first.id}/payments`)
      .set("Authorization", ownerAuth)
      .send({ methodId: seed.cashMethodId, amountMinor: 2280, totalMinor: 0 });
    assert.equal(tampered.status, 400);
    assert.equal(tampered.body.error.code, "validation_error");
    assert.deepEqual(
      tampered.body.error.issues.map((issue: { field: string }) => issue.field),
      ["totalMinor"],
    );

    const cashPaid = await request(app)
      .post(`/api/orders/${first.id}/payments`)
      .set("Authorization", ownerAuth)
      .send({ methodId: seed.cashMethodId, amountMinor: 2280, tenderedMinor: 3000 });
    assert.equal(cashPaid.status, 201);
    let order = cashPaid.body.order;
    assert.equal(order.status, "completed");
    assert.equal(order.paymentStatus, "paid");
    assert.equal(order.amountPaidMinor, 2280);
    assert.equal(order.amountRefundedMinor, 0);
    assert.equal(order.balanceMinor, 0);
    assert.equal(typeof order.completedAt, "string");
    assert.equal(order.payments.length, 1);
    assert.equal(order.payments[0].methodId, seed.cashMethodId);
    assert.equal(order.payments[0].methodName, "Cash");
    assert.equal(order.payments[0].methodKind, "cash");
    assert.equal(order.payments[0].amountMinor, 2280);
    assert.equal(order.payments[0].tenderedMinor, 3000);
    assert.equal(order.payments[0].changeMinor, 720);
    assert.equal(order.payments[0].reference, "");
    assert.deepEqual(order.refunds, []);
    assert.deepEqual(
      order.statusHistory.map((event: { fromStatus: string | null; toStatus: string }) => [
        event.fromStatus,
        event.toStatus,
      ]),
      [
        [null, "open"],
        ["open", "completed"],
      ],
    );
    assert.equal(order.statusHistory.at(-1).changedByUserId, ownerId);

    const afterCompletePayment = await request(app)
      .post(`/api/orders/${first.id}/payments`)
      .set("Authorization", ownerAuth)
      .send({ methodId: seed.cashMethodId, amountMinor: 100 });
    assert.equal(afterCompletePayment.status, 409);
    assert.equal(afterCompletePayment.body.error.code, "order_not_payable");
    assert.equal(
      (await request(app).post(`/api/orders/${first.id}/complete`).set("Authorization", ownerAuth))
        .status,
      409,
    );
    assert.equal(
      (
        await request(app)
          .patch(`/api/orders/${first.id}`)
          .set("Authorization", ownerAuth)
          .send({ notes: "late edit" })
      ).status,
      409,
    );
    assert.equal(
      (await request(app).post(`/api/orders/${first.id}/hold`).set("Authorization", ownerAuth)).body
        .error.code,
      "invalid_order_state",
    );
    assert.equal(
      (
        await request(app)
          .post(`/api/orders/${first.id}/cancel`)
          .set("Authorization", ownerAuth)
          .send({})
      ).status,
      409,
    );

    const split = await createOrderWithTea(app, ownerAuth, seed.productId);
    assert.equal(split.totalMinor, 1140);
    const partial = await request(app)
      .post(`/api/orders/${split.id}/payments`)
      .set("Authorization", ownerAuth)
      .send({ methodId: seed.cashMethodId, tenderedMinor: 500 });
    assert.equal(partial.status, 201);
    order = partial.body.order;
    assert.equal(order.status, "open");
    assert.equal(order.paymentStatus, "partial");
    assert.equal(order.amountPaidMinor, 500);
    assert.equal(order.balanceMinor, 640);
    assert.equal(order.payments[0].amountMinor, 500);
    assert.equal(order.payments[0].tenderedMinor, 500);
    assert.equal(order.payments[0].changeMinor, 0);

    for (const response of [
      await request(app)
        .patch(`/api/orders/${split.id}`)
        .set("Authorization", ownerAuth)
        .send({ notes: "locked" }),
      await request(app)
        .post(`/api/orders/${split.id}/items`)
        .set("Authorization", ownerAuth)
        .send({ productId: seed.productId }),
      await request(app)
        .patch(`/api/orders/${split.id}/items/${split.itemId}`)
        .set("Authorization", ownerAuth)
        .send({ quantity: 2 }),
      await request(app)
        .delete(`/api/orders/${split.id}/items/${split.itemId}`)
        .set("Authorization", ownerAuth),
      await request(app).post(`/api/orders/${split.id}/hold`).set("Authorization", ownerAuth),
      await request(app)
        .post(`/api/orders/${split.id}/cancel`)
        .set("Authorization", ownerAuth)
        .send({}),
    ]) {
      assert.equal(response.status, 409);
      assert.equal(response.body.error.code, "order_has_payments");
    }

    const cardPaid = await request(app)
      .post(`/api/orders/${split.id}/payments`)
      .set("Authorization", ownerAuth)
      .send({ methodId: seed.cardMethodId, amountMinor: 640, reference: "AUTH-9" });
    assert.equal(cardPaid.status, 201);
    order = cardPaid.body.order;
    assert.equal(order.status, "completed");
    assert.equal(order.paymentStatus, "paid");
    assert.equal(order.amountPaidMinor, 1140);
    assert.equal(order.balanceMinor, 0);
    assert.equal(order.payments.length, 2);
    assert.equal(order.payments[1].methodId, seed.cardMethodId);
    assert.equal(order.payments[1].methodName, "Card");
    assert.equal(order.payments[1].methodKind, "card");
    assert.equal(order.payments[1].amountMinor, 640);
    assert.equal(order.payments[1].tenderedMinor, 640);
    assert.equal(order.payments[1].changeMinor, 0);
    assert.equal(order.payments[1].reference, "AUTH-9");
    assert.equal(order.statusHistory.at(-1).toStatus, "completed");

    const invalidOrder = await createOrderWithTea(app, ownerAuth, seed.productId);
    const invalidPayments = [
      [{ methodId: seed.cardMethodId, amountMinor: 100, tenderedMinor: 200 }, 400, "tenderedMinor"],
      [{ methodId: seed.cashMethodId, amountMinor: 500, tenderedMinor: 400 }, 400, "tenderedMinor"],
      [{ methodId: seed.cardMethodId }, 400, "payment"],
      [{ methodId: seed.cashMethodId, amountMinor: 1141 }, 409, null],
      [{ methodId: seed.cardMethodId, amountMinor: 0 }, 400, "amountMinor"],
      [{ methodId: "missing-method", amountMinor: 100 }, 400, "methodId"],
    ] as const;
    for (const [payload, status, field] of invalidPayments) {
      const response = await request(app)
        .post(`/api/orders/${invalidOrder.id}/payments`)
        .set("Authorization", ownerAuth)
        .send(payload);
      assert.equal(response.status, status, JSON.stringify(payload));
      if (field) {
        assert.ok(
          response.body.error.issues.some((issue: { field: string }) => issue.field === field),
          JSON.stringify(response.body),
        );
      } else {
        assert.equal(response.body.error.code, "payment_exceeds_balance");
      }
    }
    const untouched = await request(app)
      .get(`/api/orders/${invalidOrder.id}`)
      .set("Authorization", ownerAuth);
    assert.equal(untouched.body.order.status, "open");
    assert.equal(untouched.body.order.payments.length, 0);

    const overTendered = await request(app)
      .post(`/api/orders/${invalidOrder.id}/payments`)
      .set("Authorization", ownerAuth)
      .send({ methodId: seed.cashMethodId, tenderedMinor: 2000 });
    assert.equal(overTendered.status, 201);
    order = overTendered.body.order;
    assert.equal(order.status, "completed");
    assert.equal(order.payments[0].amountMinor, 1140);
    assert.equal(order.payments[0].tenderedMinor, 2000);
    assert.equal(order.payments[0].changeMinor, 860);

    const held = await createOrderWithTea(app, ownerAuth, seed.productId);
    assert.equal(
      (await request(app).post(`/api/orders/${held.id}/hold`).set("Authorization", ownerAuth))
        .status,
      200,
    );
    const heldPayment = await request(app)
      .post(`/api/orders/${held.id}/payments`)
      .set("Authorization", ownerAuth)
      .send({ methodId: seed.cashMethodId, amountMinor: 1140 });
    assert.equal(heldPayment.status, 409);
    assert.equal(heldPayment.body.error.code, "order_not_payable");

    const audit = await request(app).get("/api/audit?limit=200").set("Authorization", ownerAuth);
    const actions = audit.body.events.map((event: { action: string }) => event.action);
    assert.ok(actions.includes("order.payment_recorded"));
    assert.ok(actions.includes("order.completed"));
    const payableEvent = audit.body.events.find(
      (event: { action: string; entityId: string }) =>
        event.action === "order.payment_recorded" && event.entityId === first.id,
    );
    assert.equal(payableEvent.actor.id, ownerId);
    assert.equal(payableEvent.metadata.amountMinor, 2280);
    assert.equal(payableEvent.metadata.changeMinor, 720);
    assert.equal(payableEvent.metadata.completed, true);
  } finally {
    ctx.cleanup();
  }
});

test("refunds settle completed and open orders with limits, and zero-total orders complete", async () => {
  const ctx = await createPaymentsContext();
  try {
    const { app, ownerAuth, ownerId, seed } = ctx;

    const completed = await createOrderWithTea(app, ownerAuth, seed.productId);
    assert.equal(completed.totalMinor, 1140);
    const paid = await request(app)
      .post(`/api/orders/${completed.id}/payments`)
      .set("Authorization", ownerAuth)
      .send({ methodId: seed.cardMethodId, amountMinor: 1140 });
    assert.equal(paid.status, 201);

    const tamperedRefund = await request(app)
      .post(`/api/orders/${completed.id}/refunds`)
      .set("Authorization", ownerAuth)
      .send({ methodId: seed.cashMethodId, amountMinor: 100, netPaidMinor: 1140 });
    assert.equal(tamperedRefund.status, 400);
    assert.equal(tamperedRefund.body.error.code, "validation_error");

    const partialRefund = await request(app)
      .post(`/api/orders/${completed.id}/refunds`)
      .set("Authorization", ownerAuth)
      .send({ methodId: seed.cashMethodId, amountMinor: 500, reason: "  Spilled  " });
    assert.equal(partialRefund.status, 201);
    let order = partialRefund.body.order;
    assert.equal(order.status, "completed");
    assert.equal(order.paymentStatus, "partially_refunded");
    assert.equal(order.amountPaidMinor, 1140);
    assert.equal(order.amountRefundedMinor, 500);
    assert.equal(order.balanceMinor, 0);
    assert.equal(order.refunds.length, 1);
    assert.equal(order.refunds[0].methodId, seed.cashMethodId);
    assert.equal(order.refunds[0].methodName, "Cash");
    assert.equal(order.refunds[0].methodKind, "cash");
    assert.equal(order.refunds[0].amountMinor, 500);
    assert.equal(order.refunds[0].reason, "Spilled");
    assert.equal(order.refunds[0].createdByUserId, ownerId);

    const tooMuch = await request(app)
      .post(`/api/orders/${completed.id}/refunds`)
      .set("Authorization", ownerAuth)
      .send({ methodId: seed.cashMethodId, amountMinor: 641 });
    assert.equal(tooMuch.status, 409);
    assert.equal(tooMuch.body.error.code, "refund_exceeds_paid");

    const remainingRefund = await request(app)
      .post(`/api/orders/${completed.id}/refunds`)
      .set("Authorization", ownerAuth)
      .send({ methodId: seed.cardMethodId, amountMinor: 640 });
    assert.equal(remainingRefund.status, 201);
    order = remainingRefund.body.order;
    assert.equal(order.paymentStatus, "refunded");
    assert.equal(order.amountPaidMinor, 1140);
    assert.equal(order.amountRefundedMinor, 1140);
    assert.equal(order.status, "completed");
    assert.equal(order.balanceMinor, 0);
    assert.equal(order.refunds.length, 2);

    const extraRefund = await request(app)
      .post(`/api/orders/${completed.id}/refunds`)
      .set("Authorization", ownerAuth)
      .send({ methodId: seed.cashMethodId, amountMinor: 1 });
    assert.equal(extraRefund.status, 409);
    assert.equal(extraRefund.body.error.code, "refund_exceeds_paid");

    const openOrder = await createOrderWithTea(app, ownerAuth, seed.productId);
    const partialPayment = await request(app)
      .post(`/api/orders/${openOrder.id}/payments`)
      .set("Authorization", ownerAuth)
      .send({ methodId: seed.cashMethodId, amountMinor: 300 });
    assert.equal(partialPayment.status, 201);
    assert.equal(partialPayment.body.order.paymentStatus, "partial");
    assert.equal(partialPayment.body.order.balanceMinor, 840);

    const overRefundOpen = await request(app)
      .post(`/api/orders/${openOrder.id}/refunds`)
      .set("Authorization", ownerAuth)
      .send({ methodId: seed.cashMethodId, amountMinor: 301 });
    assert.equal(overRefundOpen.status, 409);
    assert.equal(overRefundOpen.body.error.code, "refund_exceeds_paid");

    const refundOpen = await request(app)
      .post(`/api/orders/${openOrder.id}/refunds`)
      .set("Authorization", ownerAuth)
      .send({ methodId: seed.cashMethodId, amountMinor: 300, reason: "Void" });
    assert.equal(refundOpen.status, 201);
    order = refundOpen.body.order;
    assert.equal(order.status, "open");
    assert.equal(order.paymentStatus, "refunded");
    assert.equal(order.amountPaidMinor, 300);
    assert.equal(order.amountRefundedMinor, 300);
    assert.equal(order.balanceMinor, 1140);

    const unlockedEdit = await request(app)
      .patch(`/api/orders/${openOrder.id}/items/${openOrder.itemId}`)
      .set("Authorization", ownerAuth)
      .send({ quantity: 2 });
    assert.equal(unlockedEdit.status, 200);
    assert.equal(unlockedEdit.body.order.totalMinor, 2280);
    assert.equal(unlockedEdit.body.order.balanceMinor, 2280);
    const cancelled = await request(app)
      .post(`/api/orders/${openOrder.id}/cancel`)
      .set("Authorization", ownerAuth)
      .send({ reason: "Refunded" });
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.body.order.status, "cancelled");
    const refundCancelled = await request(app)
      .post(`/api/orders/${openOrder.id}/refunds`)
      .set("Authorization", ownerAuth)
      .send({ methodId: seed.cashMethodId, amountMinor: 10 });
    assert.equal(refundCancelled.status, 409);
    assert.equal(refundCancelled.body.error.code, "order_not_refundable");

    const zeroTotal = await createOrderWithTea(app, ownerAuth, seed.productId);
    const discounted = await request(app)
      .patch(`/api/orders/${zeroTotal.id}`)
      .set("Authorization", ownerAuth)
      .send({ discount: { type: "percent", basisPoints: 10_000 } });
    assert.equal(discounted.status, 200);
    assert.equal(discounted.body.order.totalMinor, 0);
    assert.equal(discounted.body.order.paymentStatus, "unpaid");
    assert.equal(discounted.body.order.balanceMinor, 0);
    const paymentOnZero = await request(app)
      .post(`/api/orders/${zeroTotal.id}/payments`)
      .set("Authorization", ownerAuth)
      .send({ methodId: seed.cashMethodId, amountMinor: 100 });
    assert.equal(paymentOnZero.status, 409);
    assert.equal(paymentOnZero.body.error.code, "order_has_no_balance");

    const completedZero = await request(app)
      .post(`/api/orders/${zeroTotal.id}/complete`)
      .set("Authorization", ownerAuth);
    assert.equal(completedZero.status, 200);
    order = completedZero.body.order;
    assert.equal(order.status, "completed");
    assert.equal(order.paymentStatus, "paid");
    assert.equal(order.balanceMinor, 0);
    assert.equal(typeof order.completedAt, "string");
    assert.equal(order.statusHistory.at(-1).toStatus, "completed");

    const emptyOrder = await request(app)
      .post("/api/orders")
      .set("Authorization", ownerAuth)
      .send({ orderType: "takeaway" });
    const completeEmpty = await request(app)
      .post(`/api/orders/${emptyOrder.body.order.id}/complete`)
      .set("Authorization", ownerAuth);
    assert.equal(completeEmpty.status, 409);
    assert.equal(completeEmpty.body.error.code, "order_empty");

    const unpaidOrder = await createOrderWithTea(app, ownerAuth, seed.productId);
    const completeUnpaid = await request(app)
      .post(`/api/orders/${unpaidOrder.id}/complete`)
      .set("Authorization", ownerAuth);
    assert.equal(completeUnpaid.status, 409);
    assert.equal(completeUnpaid.body.error.code, "order_has_balance");

    const audit = await request(app).get("/api/audit?limit=200").set("Authorization", ownerAuth);
    const completion = audit.body.events.find(
      (event: { action: string; entityId: string; metadata: { zeroTotal?: boolean } }) =>
        event.action === "order.completed" &&
        event.entityId === zeroTotal.id &&
        event.metadata.zeroTotal === true,
    );
    assert.ok(completion);
    const refundEvents = audit.body.events.filter(
      (event: { action: string; entityId: string }) =>
        event.action === "order.refunded" && event.entityId === completed.id,
    );
    assert.equal(refundEvents.length, 2);
  } finally {
    ctx.cleanup();
  }
});

test("payment methods enforce permissions, unique names, snapshots, and order permissions", async () => {
  const ctx = await createPaymentsContext();
  try {
    const { app, ownerAuth, seed } = ctx;

    for (const [username, role, password] of [
      ["cashier1", "cashier", "CashierPass1"],
      ["cashier2", "cashier", "CashierPass2"],
      ["manager1", "manager", "ManagerPass1"],
      ["chef1", "chef", "ChefPass123"],
    ] as const) {
      const created = await request(app)
        .post("/api/users")
        .set("Authorization", ownerAuth)
        .send({ username, displayName: username, role, password });
      assert.equal(created.status, 201);
    }
    const cashier = bearer((await loginAs(app, "cashier1", "CashierPass1")).token);
    const cashierTwo = bearer((await loginAs(app, "cashier2", "CashierPass2")).token);
    const manager = bearer((await loginAs(app, "manager1", "ManagerPass1")).token);
    const chef = bearer((await loginAs(app, "chef1", "ChefPass123")).token);

    assert.equal((await request(app).get("/api/payment-methods")).status, 401);
    assert.equal(
      (await request(app).get("/api/payment-methods").set("Authorization", cashier)).status,
      200,
    );

    const createdMethod = await request(app)
      .post("/api/payment-methods")
      .set("Authorization", ownerAuth)
      .send({ name: "  Wallet ", kind: "custom", sortOrder: 5 });
    assert.equal(createdMethod.status, 201);
    const wallet = createdMethod.body.method;
    assert.equal(wallet.name, "Wallet");
    assert.equal(wallet.kind, "custom");
    assert.equal(wallet.active, true);
    assert.equal(wallet.sortOrder, 5);

    const duplicate = await request(app)
      .post("/api/payment-methods")
      .set("Authorization", ownerAuth)
      .send({ name: "wallet", kind: "cash" });
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.body.error.code, "payment_method_name_taken");

    const invalidMethod = await request(app)
      .post("/api/payment-methods")
      .set("Authorization", ownerAuth)
      .send({ name: "", kind: "cash", extra: true });
    assert.equal(invalidMethod.status, 400);
    const invalidFields = invalidMethod.body.error.issues.map(
      (issue: { field: string }) => issue.field,
    );
    assert.ok(invalidFields.includes("name"));
    assert.ok(invalidFields.includes("extra"));

    for (const forbidden of [
      request(app)
        .post("/api/payment-methods")
        .set("Authorization", cashier)
        .send({ name: "Other", kind: "cash" }),
      request(app)
        .patch(`/api/payment-methods/${wallet.id}`)
        .set("Authorization", cashier)
        .send({ active: false }),
      request(app).delete(`/api/payment-methods/${wallet.id}`).set("Authorization", cashier),
      request(app)
        .post("/api/payment-methods")
        .set("Authorization", manager)
        .send({ name: "Other", kind: "cash" }),
      request(app)
        .patch(`/api/payment-methods/${wallet.id}`)
        .set("Authorization", manager)
        .send({ active: false }),
    ]) {
      const response = await forbidden;
      assert.equal(response.status, 403);
      assert.equal(response.body.error.code, "forbidden");
    }

    const renamed = await request(app)
      .patch(`/api/payment-methods/${wallet.id}`)
      .set("Authorization", ownerAuth)
      .send({ name: "E-Wallet" });
    assert.equal(renamed.status, 200);
    assert.equal(renamed.body.method.name, "E-Wallet");
    const renameConflict = await request(app)
      .patch(`/api/payment-methods/${wallet.id}`)
      .set("Authorization", ownerAuth)
      .send({ name: "cash" });
    assert.equal(renameConflict.status, 409);
    assert.equal(renameConflict.body.error.code, "payment_method_name_taken");
    assert.equal(
      (
        await request(app)
          .patch("/api/payment-methods/missing")
          .set("Authorization", ownerAuth)
          .send({ active: false })
      ).status,
      404,
    );
    assert.equal(
      (await request(app).delete("/api/payment-methods/missing").set("Authorization", ownerAuth))
        .status,
      404,
    );

    const order = await createOrderWithTea(app, ownerAuth, seed.productId);
    const paid = await request(app)
      .post(`/api/orders/${order.id}/payments`)
      .set("Authorization", ownerAuth)
      .send({ methodId: wallet.id, amountMinor: 1140 });
    assert.equal(paid.status, 201);
    assert.equal(paid.body.order.status, "completed");
    assert.equal(paid.body.order.payments[0].methodName, "E-Wallet");
    assert.equal(paid.body.order.payments[0].methodKind, "custom");
    assert.equal(paid.body.order.payments[0].methodId, wallet.id);

    const refunded = await request(app)
      .post(`/api/orders/${order.id}/refunds`)
      .set("Authorization", ownerAuth)
      .send({ methodId: wallet.id, amountMinor: 200 });
    assert.equal(refunded.status, 201);
    assert.equal(refunded.body.order.refunds[0].methodName, "E-Wallet");
    assert.equal(refunded.body.order.refunds[0].methodKind, "custom");

    const deactivated = await request(app)
      .patch(`/api/payment-methods/${wallet.id}`)
      .set("Authorization", ownerAuth)
      .send({ active: false });
    assert.equal(deactivated.status, 200);
    assert.equal(deactivated.body.method.active, false);
    const otherOrder = await createOrderWithTea(app, ownerAuth, seed.productId);
    const inactivePayment = await request(app)
      .post(`/api/orders/${otherOrder.id}/payments`)
      .set("Authorization", ownerAuth)
      .send({ methodId: wallet.id, amountMinor: 1140 });
    assert.equal(inactivePayment.status, 400);
    assert.ok(
      inactivePayment.body.error.issues.some(
        (issue: { field: string }) => issue.field === "methodId",
      ),
    );

    const deleted = await request(app)
      .delete(`/api/payment-methods/${wallet.id}`)
      .set("Authorization", ownerAuth);
    assert.equal(deleted.status, 200);
    const snapshotOrder = await request(app)
      .get(`/api/orders/${order.id}`)
      .set("Authorization", ownerAuth);
    assert.equal(snapshotOrder.body.order.payments[0].methodId, null);
    assert.equal(snapshotOrder.body.order.payments[0].methodName, "E-Wallet");
    assert.equal(snapshotOrder.body.order.payments[0].methodKind, "custom");
    assert.equal(snapshotOrder.body.order.refunds[0].methodId, null);
    assert.equal(snapshotOrder.body.order.refunds[0].methodName, "E-Wallet");

    const summaryList = await request(app).get("/api/orders").set("Authorization", ownerAuth);
    const summary = summaryList.body.orders.find((entry: { id: string }) => entry.id === order.id);
    assert.equal(summary.paymentStatus, "partially_refunded");
    assert.equal(summary.amountPaidMinor, 1140);
    assert.equal(summary.amountRefundedMinor, 200);
    assert.equal(summary.balanceMinor, 0);
    assert.equal(summary.itemCount, 1);

    const chefOrder = await createOrderWithTea(app, ownerAuth, seed.productId);
    for (const forbidden of [
      request(app)
        .post(`/api/orders/${chefOrder.id}/payments`)
        .set("Authorization", chef)
        .send({ methodId: seed.cashMethodId, amountMinor: 1140 }),
      request(app).post(`/api/orders/${chefOrder.id}/complete`).set("Authorization", chef),
      request(app)
        .post(`/api/orders/${chefOrder.id}/refunds`)
        .set("Authorization", chef)
        .send({ methodId: seed.cashMethodId, amountMinor: 100 }),
    ]) {
      const response = await forbidden;
      assert.equal(response.status, 403);
      assert.equal(response.body.error.code, "forbidden");
    }

    const cashierPaid = await request(app)
      .post(`/api/orders/${chefOrder.id}/payments`)
      .set("Authorization", cashier)
      .send({ methodId: seed.cashMethodId, amountMinor: 1140 });
    assert.equal(cashierPaid.status, 201);
    assert.equal(cashierPaid.body.order.status, "completed");
    const cashierRefund = await request(app)
      .post(`/api/orders/${chefOrder.id}/refunds`)
      .set("Authorization", cashier)
      .send({ methodId: seed.cashMethodId, amountMinor: 100 });
    assert.equal(cashierRefund.status, 201);

    const cashierOrder = await createOrderWithTea(app, cashierTwo, seed.productId);
    assert.equal(cashierOrder.totalMinor, 1140);
    assert.equal(
      (
        await request(app)
          .post(`/api/orders/${cashierOrder.id}/payments`)
          .set("Authorization", cashierTwo)
          .send({ methodId: seed.cardMethodId, amountMinor: 1140 })
      ).status,
      201,
    );

    const audit = await request(app).get("/api/audit?limit=200").set("Authorization", ownerAuth);
    const actions = audit.body.events.map((event: { action: string }) => event.action);
    for (const action of [
      "payment_method.created",
      "payment_method.updated",
      "payment_method.deleted",
      "order.payment_recorded",
      "order.refunded",
    ]) {
      assert.ok(actions.includes(action), action);
    }
  } finally {
    ctx.cleanup();
  }
});
