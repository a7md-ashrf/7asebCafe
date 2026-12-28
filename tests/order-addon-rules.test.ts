import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import request from "supertest";
import { createPosApp } from "../main/server";
import { setupAndLogin, TEST_JWT_SECRET } from "./helpers/auth-fixtures";
import { createStaticFixture, createTestDatabase } from "./helpers/fixtures";

test("order items enforce add-on group minimum and maximum selections", async () => {
  const staticDir = createStaticFixture();
  const database = createTestDatabase();
  const app = createPosApp({
    staticDir,
    mediaDir: path.join(staticDir, "media"),
    database,
    jwtSecret: TEST_JWT_SECRET,
    version: "1.0.0",
  });

  try {
    const owner = await setupAndLogin(app);
    const auth = `Bearer ${owner.token}`;

    const requiredGroup = await request(app)
      .post("/api/catalog/addon-groups")
      .set("Authorization", auth)
      .send({ name: "Syrup", required: true, minSelections: 1, maxSelections: 2 });
    assert.equal(requiredGroup.status, 201);
    const requiredGroupId = requiredGroup.body.group.id as string;
    const requiredAddonIds: string[] = [];
    for (const name of ["Vanilla", "Caramel", "Hazelnut"]) {
      const addon = await request(app)
        .post(`/api/catalog/addon-groups/${requiredGroupId}/addons`)
        .set("Authorization", auth)
        .send({ name, priceMinor: 100, sortOrder: requiredAddonIds.length });
      assert.equal(addon.status, 201);
      requiredAddonIds.push(addon.body.addon.id as string);
    }

    const extrasGroup = await request(app)
      .post("/api/catalog/addon-groups")
      .set("Authorization", auth)
      .send({ name: "Extras", minSelections: 0, maxSelections: 1 });
    assert.equal(extrasGroup.status, 201);
    const extrasGroupId = extrasGroup.body.group.id as string;
    const extraAddonIds: string[] = [];
    for (const name of ["Cream", "Marshmallow"]) {
      const addon = await request(app)
        .post(`/api/catalog/addon-groups/${extrasGroupId}/addons`)
        .set("Authorization", auth)
        .send({ name, priceMinor: 50 });
      assert.equal(addon.status, 201);
      extraAddonIds.push(addon.body.addon.id as string);
    }

    const product = await request(app)
      .post("/api/catalog/products")
      .set("Authorization", auth)
      .send({ name: "Latte", priceMinor: 1200 });
    assert.equal(product.status, 201);
    const productId = product.body.product.id as string;
    assert.equal(
      (
        await request(app)
          .put(`/api/catalog/products/${productId}/addon-groups`)
          .set("Authorization", auth)
          .send({ addonGroupIds: [requiredGroupId, extrasGroupId] })
      ).status,
      200,
    );

    const order = await request(app)
      .post("/api/orders")
      .set("Authorization", auth)
      .send({ orderType: "takeaway" });
    assert.equal(order.status, 201);
    const orderId = order.body.order.id as string;

    const missingRequired = await request(app)
      .post(`/api/orders/${orderId}/items`)
      .set("Authorization", auth)
      .send({ productId });
    assert.equal(missingRequired.status, 400);
    assert.equal(missingRequired.body.error.code, "validation_error");
    assert.ok(
      missingRequired.body.error.issues.some(
        (issue: { field: string; message: string }) =>
          issue.field === "addons" && issue.message.includes("at least 1"),
      ),
    );

    const tooMany = await request(app)
      .post(`/api/orders/${orderId}/items`)
      .set("Authorization", auth)
      .send({
        productId,
        addons: requiredAddonIds.map((id) => ({ addonId: id })),
      });
    assert.equal(tooMany.status, 400);
    assert.ok(
      tooMany.body.error.issues.some((issue: { message: string }) =>
        issue.message.includes("at most 2"),
      ),
    );

    const tooManyExtras = await request(app)
      .post(`/api/orders/${orderId}/items`)
      .set("Authorization", auth)
      .send({
        productId,
        addons: [
          { addonId: requiredAddonIds[0] },
          { addonId: extraAddonIds[0] },
          { addonId: extraAddonIds[1] },
        ],
      });
    assert.equal(tooManyExtras.status, 400);
    assert.ok(
      tooManyExtras.body.error.issues.some((issue: { message: string }) =>
        issue.message.includes("at most 1"),
      ),
    );

    const valid = await request(app)
      .post(`/api/orders/${orderId}/items`)
      .set("Authorization", auth)
      .send({
        productId,
        addons: [
          { addonId: requiredAddonIds[0] },
          { addonId: requiredAddonIds[1] },
          { addonId: extraAddonIds[0] },
        ],
      });
    assert.equal(valid.status, 201);
    const itemId = valid.body.order.items[0].id as string;
    assert.equal(valid.body.order.items[0].addons.length, 3);
    assert.equal(valid.body.order.totalMinor, 1200 + 100 + 100 + 50);

    const clearedUpdate = await request(app)
      .patch(`/api/orders/${orderId}/items/${itemId}`)
      .set("Authorization", auth)
      .send({ addons: [] });
    assert.equal(clearedUpdate.status, 400);
    assert.ok(
      clearedUpdate.body.error.issues.some((issue: { message: string }) =>
        issue.message.includes("at least 1"),
      ),
    );

    const validUpdate = await request(app)
      .patch(`/api/orders/${orderId}/items/${itemId}`)
      .set("Authorization", auth)
      .send({ addons: [{ addonId: requiredAddonIds[2] }] });
    assert.equal(validUpdate.status, 200);
    assert.equal(validUpdate.body.order.items[0].addons.length, 1);
    assert.equal(validUpdate.body.order.items[0].addons[0].addonName, "Hazelnut");
    assert.equal(validUpdate.body.order.totalMinor, 1300);
  } finally {
    database.close();
    fs.rmSync(staticDir, { recursive: true, force: true });
  }
});
