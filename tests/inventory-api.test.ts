import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { Express } from "express";
import request from "supertest";
import { createPosApp } from "../main/server";
import { loginAs, setupAndLogin, TEST_JWT_SECRET } from "./helpers/auth-fixtures";
import { createStaticFixture, createTestDatabase } from "./helpers/fixtures";

interface InventoryContext {
  app: Express;
  database: ReturnType<typeof createTestDatabase>;
  ownerAuth: string;
  cleanup(): void;
}

function bearer(token: string): string {
  return `Bearer ${token}`;
}

async function createInventoryContext(): Promise<InventoryContext> {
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
  role: "manager" | "cashier" | "chef",
): Promise<string> {
  const created = await request(app)
    .post("/api/users")
    .set("Authorization", ownerAuth)
    .send({ username, displayName: username, role, password: "StaffPass123" });
  assert.equal(created.status, 201);
  return bearer((await loginAs(app, username, "StaffPass123")).token);
}

async function createSupplier(app: Express, auth: string, name: string): Promise<string> {
  const response = await request(app)
    .post("/api/inventory/suppliers")
    .set("Authorization", auth)
    .send({ name });
  assert.equal(response.status, 201);
  return response.body.supplier.id as string;
}

async function createItem(
  app: Express,
  auth: string,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const response = await request(app)
    .post("/api/inventory/items")
    .set("Authorization", auth)
    .send(body);
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body.item;
}

async function createProduct(
  app: Express,
  auth: string,
  name: string,
  priceMinor = 2500,
): Promise<string> {
  const response = await request(app)
    .post("/api/catalog/products")
    .set("Authorization", auth)
    .send({ name, priceMinor });
  assert.equal(response.status, 201);
  return response.body.product.id as string;
}

test("inventory suppliers and items enforce validation, permissions, uniqueness, and delete guards", async () => {
  const ctx = await createInventoryContext();
  try {
    const { app, database, ownerAuth } = ctx;
    assert.equal((await request(app).get("/api/inventory/items")).status, 401);
    assert.equal((await request(app).get("/api/inventory/suppliers")).status, 401);

    const managerAuth = await createUser(app, ownerAuth, "manager1", "manager");
    const cashierAuth = await createUser(app, ownerAuth, "cashier1", "cashier");
    const chefAuth = await createUser(app, ownerAuth, "chef1", "chef");
    assert.equal(
      (await request(app).get("/api/inventory/items").set("Authorization", cashierAuth)).status,
      403,
    );
    assert.equal(
      (await request(app).get("/api/inventory/items").set("Authorization", chefAuth)).status,
      200,
    );
    assert.equal(
      (
        await request(app)
          .post("/api/inventory/suppliers")
          .set("Authorization", chefAuth)
          .send({ name: "Blocked" })
      ).status,
      403,
    );

    const invalidSupplier = await request(app)
      .post("/api/inventory/suppliers")
      .set("Authorization", ownerAuth)
      .send({ name: "", email: "bad", extra: 1 });
    assert.equal(invalidSupplier.status, 400);
    const supplierFields = invalidSupplier.body.error.issues.map(
      (issue: { field: string }) => issue.field,
    );
    for (const field of ["name", "email", "extra"]) {
      assert.ok(supplierFields.includes(field), field);
    }

    const createdSupplier = await request(app)
      .post("/api/inventory/suppliers")
      .set("Authorization", ownerAuth)
      .send({
        name: " Roasters Co ",
        contactName: " Mona ",
        phone: "+20 100 123",
        email: "orders@roasters.test",
        notes: " Main ",
      });
    assert.equal(createdSupplier.status, 201);
    const supplier = createdSupplier.body.supplier;
    assert.equal(supplier.name, "Roasters Co");
    assert.equal(supplier.contactName, "Mona");
    assert.equal(supplier.phone, "+20 100 123");
    assert.equal(supplier.email, "orders@roasters.test");
    assert.equal(supplier.notes, "Main");
    assert.equal(supplier.active, true);
    assert.equal(supplier.itemsCount, 0);

    const duplicateSupplier = await request(app)
      .post("/api/inventory/suppliers")
      .set("Authorization", ownerAuth)
      .send({ name: "roasters co" });
    assert.equal(duplicateSupplier.status, 409);
    assert.equal(duplicateSupplier.body.error.code, "supplier_name_taken");

    const secondSupplier = await createSupplier(app, ownerAuth, "Second Supplier");
    const renamed = await request(app)
      .patch(`/api/inventory/suppliers/${secondSupplier}`)
      .set("Authorization", ownerAuth)
      .send({ active: false, notes: "  Paused  " });
    assert.equal(renamed.status, 200);
    assert.equal(renamed.body.supplier.active, false);
    assert.equal(renamed.body.supplier.notes, "Paused");
    const conflictRename = await request(app)
      .patch(`/api/inventory/suppliers/${secondSupplier}`)
      .set("Authorization", ownerAuth)
      .send({ name: "ROASTERS CO" });
    assert.equal(conflictRename.status, 409);

    const searched = await request(app)
      .get("/api/inventory/suppliers?search=mona&active=true")
      .set("Authorization", managerAuth);
    assert.equal(searched.status, 200);
    assert.deepEqual(
      searched.body.suppliers.map((row: { name: string }) => row.name),
      ["Roasters Co"],
    );
    const activeList = await request(app)
      .get("/api/inventory/suppliers?active=true")
      .set("Authorization", ownerAuth);
    assert.equal(activeList.body.suppliers.length, 1);

    const invalidItem = await request(app)
      .post("/api/inventory/items")
      .set("Authorization", ownerAuth)
      .send({ name: "", unit: "", openingStockMilli: -5, supplierId: "missing" });
    assert.equal(invalidItem.status, 400);
    const invalidItemFields = invalidItem.body.error.issues.map(
      (issue: { field: string }) => issue.field,
    );
    for (const field of ["name", "unit", "openingStockMilli"]) {
      assert.ok(invalidItemFields.includes(field), field);
    }

    const createdItem = await createItem(app, ownerAuth, {
      name: "Coffee Beans",
      unit: "g",
      supplierId: supplier.id,
      reorderLevelMilli: 5000,
      openingStockMilli: 10000,
      notes: " Whole bean ",
    });
    assert.equal(createdItem.name, "Coffee Beans");
    assert.equal(createdItem.unit, "g");
    assert.equal(createdItem.supplierId, supplier.id);
    assert.equal(createdItem.supplierName, "Roasters Co");
    assert.equal(createdItem.stockMilli, 10000);
    assert.equal(createdItem.reorderLevelMilli, 5000);
    assert.equal(createdItem.stockStatus, "ok");
    assert.equal(createdItem.active, true);
    assert.equal(createdItem.notes, "Whole bean");
    const itemId = createdItem.id as string;

    const openingMovements = await request(app)
      .get(`/api/inventory/movements?itemId=${itemId}`)
      .set("Authorization", chefAuth);
    assert.equal(openingMovements.status, 200);
    assert.equal(openingMovements.body.movements.length, 1);
    assert.equal(openingMovements.body.movements[0].movementType, "opening");
    assert.equal(openingMovements.body.movements[0].quantityDeltaMilli, 10000);
    assert.equal(openingMovements.body.movements[0].itemName, "Coffee Beans");
    assert.equal(openingMovements.body.movements[0].itemUnit, "g");

    const duplicateItem = await request(app)
      .post("/api/inventory/items")
      .set("Authorization", ownerAuth)
      .send({ name: "coffee beans", unit: "kg" });
    assert.equal(duplicateItem.status, 409);
    assert.equal(duplicateItem.body.error.code, "inventory_item_name_taken");

    const inactiveSupplierItem = await request(app)
      .post("/api/inventory/items")
      .set("Authorization", ownerAuth)
      .send({ name: "Tea Leaves", unit: "g", supplierId: secondSupplier });
    assert.equal(inactiveSupplierItem.status, 400);
    assert.equal(inactiveSupplierItem.body.error.code, "validation_error");
    assert.ok(
      inactiveSupplierItem.body.error.issues.some(
        (issue: { field: string }) => issue.field === "supplierId",
      ),
    );

    const deactivated = await request(app)
      .patch(`/api/inventory/suppliers/${supplier.id}`)
      .set("Authorization", ownerAuth)
      .send({ active: false });
    assert.equal(deactivated.status, 200);
    const untouchedSupplier = await request(app)
      .patch(`/api/inventory/items/${itemId}`)
      .set("Authorization", ownerAuth)
      .send({ notes: " Still linked " });
    assert.equal(untouchedSupplier.status, 200);
    assert.equal(untouchedSupplier.body.item.notes, "Still linked");
    assert.equal(untouchedSupplier.body.item.supplierId, supplier.id);
    const switchToInactive = await request(app)
      .patch(`/api/inventory/items/${itemId}`)
      .set("Authorization", ownerAuth)
      .send({ supplierId: secondSupplier });
    assert.equal(switchToInactive.status, 400);
    assert.equal(switchToInactive.body.error.code, "validation_error");

    const cannotChangeOpening = await request(app)
      .patch(`/api/inventory/items/${itemId}`)
      .set("Authorization", ownerAuth)
      .send({ openingStockMilli: 500 });
    assert.equal(cannotChangeOpening.status, 400);
    assert.ok(
      cannotChangeOpening.body.error.issues.some(
        (issue: { field: string }) => issue.field === "openingStockMilli",
      ),
    );

    const updated = await request(app)
      .patch(`/api/inventory/items/${itemId}`)
      .set("Authorization", ownerAuth)
      .send({ name: "Espresso Beans", reorderLevelMilli: 20000, unit: "g" });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.item.name, "Espresso Beans");
    assert.equal(updated.body.item.reorderLevelMilli, 20000);
    assert.equal(updated.body.item.stockStatus, "low");

    const secondItem = await createItem(app, ownerAuth, {
      name: "Coffee Beans",
      unit: "kg",
    });
    const duplicateRenameAgain = await request(app)
      .patch(`/api/inventory/items/${itemId}`)
      .set("Authorization", ownerAuth)
      .send({ name: "coffee beans" });
    assert.equal(duplicateRenameAgain.status, 409);

    const blockedDelete = await request(app)
      .delete(`/api/inventory/items/${itemId}`)
      .set("Authorization", ownerAuth);
    assert.equal(blockedDelete.status, 409);
    assert.equal(blockedDelete.body.error.code, "inventory_item_in_use");

    const deletedItem = await request(app)
      .delete(`/api/inventory/items/${secondItem.id}`)
      .set("Authorization", ownerAuth);
    assert.equal(deletedItem.status, 200);
    assert.equal(
      (
        await request(app)
          .get(`/api/inventory/items/${secondItem.id}`)
          .set("Authorization", ownerAuth)
      ).status,
      404,
    );

    const deletedSupplier = await request(app)
      .delete(`/api/inventory/suppliers/${supplier.id}`)
      .set("Authorization", ownerAuth);
    assert.equal(deletedSupplier.status, 200);
    const afterSupplierDelete = await request(app)
      .get(`/api/inventory/items/${itemId}`)
      .set("Authorization", ownerAuth);
    assert.equal(afterSupplierDelete.status, 200);
    assert.equal(afterSupplierDelete.body.item.supplierId, null);
    assert.equal(afterSupplierDelete.body.item.supplierName, null);

    const actions = (
      database.prepare("SELECT action FROM audit_log ORDER BY id ASC").all() as Array<{
        action: string;
      }>
    ).map((row) => row.action);
    for (const action of [
      "supplier.created",
      "supplier.updated",
      "supplier.deleted",
      "inventory.item_created",
      "inventory.item_updated",
      "inventory.item_deleted",
    ]) {
      assert.ok(actions.includes(action), action);
    }
  } finally {
    ctx.cleanup();
  }
});

test("stock movements update balances with manual guards, filters, and permissions", async () => {
  const ctx = await createInventoryContext();
  try {
    const { app, ownerAuth } = ctx;
    const managerAuth = await createUser(app, ownerAuth, "manager1", "manager");
    const chefAuth = await createUser(app, ownerAuth, "chef1", "chef");
    const cashierAuth = await createUser(app, ownerAuth, "cashier1", "cashier");

    const item = await createItem(app, ownerAuth, {
      name: "Milk",
      unit: "ml",
      reorderLevelMilli: 1000,
      openingStockMilli: 2000,
    });
    const itemId = item.id as string;

    const purchase = await request(app)
      .post(`/api/inventory/items/${itemId}/movements`)
      .set("Authorization", managerAuth)
      .send({ type: "purchase", quantityMilli: 5000, note: "Invoice 42" });
    assert.equal(purchase.status, 201);
    assert.equal(purchase.body.item.stockMilli, 7000);
    assert.equal(purchase.body.movement.movementType, "purchase");
    assert.equal(purchase.body.movement.quantityDeltaMilli, 5000);
    assert.equal(purchase.body.movement.note, "Invoice 42");

    const waste = await request(app)
      .post(`/api/inventory/items/${itemId}/movements`)
      .set("Authorization", ownerAuth)
      .send({ type: "waste", quantityMilli: 2000, note: "Expired" });
    assert.equal(waste.status, 201);
    assert.equal(waste.body.item.stockMilli, 5000);
    assert.equal(waste.body.movement.quantityDeltaMilli, -2000);

    const missingReason = await request(app)
      .post(`/api/inventory/items/${itemId}/movements`)
      .set("Authorization", ownerAuth)
      .send({ type: "waste", quantityMilli: 1000 });
    assert.equal(missingReason.status, 400);
    assert.ok(
      missingReason.body.error.issues.some((issue: { field: string }) => issue.field === "note"),
    );

    const excessiveWaste = await request(app)
      .post(`/api/inventory/items/${itemId}/movements`)
      .set("Authorization", ownerAuth)
      .send({ type: "waste", quantityMilli: 9000, note: "Too much" });
    assert.equal(excessiveWaste.status, 409);
    assert.equal(excessiveWaste.body.error.code, "insufficient_stock");

    const adjustmentDown = await request(app)
      .post(`/api/inventory/items/${itemId}/movements`)
      .set("Authorization", ownerAuth)
      .send({ type: "adjustment", quantityMilli: -1000, note: "Count correction" });
    assert.equal(adjustmentDown.status, 201);
    assert.equal(adjustmentDown.body.item.stockMilli, 4000);

    const adjustmentUp = await request(app)
      .post(`/api/inventory/items/${itemId}/movements`)
      .set("Authorization", ownerAuth)
      .send({ type: "adjustment", quantityMilli: 500, note: "Found bottle" });
    assert.equal(adjustmentUp.status, 201);
    assert.equal(adjustmentUp.body.item.stockMilli, 4500);

    const zeroAdjustment = await request(app)
      .post(`/api/inventory/items/${itemId}/movements`)
      .set("Authorization", ownerAuth)
      .send({ type: "adjustment", quantityMilli: 0, note: "Nothing" });
    assert.equal(zeroAdjustment.status, 400);

    const forbiddenType = await request(app)
      .post(`/api/inventory/items/${itemId}/movements`)
      .set("Authorization", ownerAuth)
      .send({ type: "usage", quantityMilli: -100, note: "System only" });
    assert.equal(forbiddenType.status, 400);

    const chefWrite = await request(app)
      .post(`/api/inventory/items/${itemId}/movements`)
      .set("Authorization", chefAuth)
      .send({ type: "purchase", quantityMilli: 100 });
    assert.equal(chefWrite.status, 403);
    assert.equal(
      (await request(app).get("/api/inventory/movements").set("Authorization", cashierAuth)).status,
      403,
    );

    const missingItem = await request(app)
      .post("/api/inventory/items/missing/movements")
      .set("Authorization", ownerAuth)
      .send({ type: "purchase", quantityMilli: 100 });
    assert.equal(missingItem.status, 404);
    assert.equal(missingItem.body.error.code, "inventory_item_not_found");

    const cleanup = await request(app)
      .post(`/api/inventory/items/${itemId}/movements`)
      .set("Authorization", ownerAuth)
      .send({ type: "waste", quantityMilli: 4500, note: "Cleanup" });
    assert.equal(cleanup.status, 201);
    assert.equal(cleanup.body.item.stockMilli, 0);
    assert.equal(cleanup.body.item.stockStatus, "out");

    const filtered = await request(app)
      .get(`/api/inventory/movements?itemId=${itemId}&type=waste`)
      .set("Authorization", chefAuth);
    assert.equal(filtered.status, 200);
    assert.equal(filtered.body.movements.length, 2);
    for (const movement of filtered.body.movements) {
      assert.equal(movement.movementType, "waste");
    }

    const limited = await request(app)
      .get(`/api/inventory/movements?itemId=${itemId}&limit=2`)
      .set("Authorization", ownerAuth);
    assert.equal(limited.status, 200);
    assert.equal(limited.body.movements.length, 2);
    assert.equal(limited.body.movements[0].note, "Cleanup");

    const invalidQuery = await request(app)
      .get("/api/inventory/movements?type=transfer&limit=0")
      .set("Authorization", ownerAuth);
    assert.equal(invalidQuery.status, 400);
    const queryFields = invalidQuery.body.error.issues.map(
      (issue: { field: string }) => issue.field,
    );
    assert.ok(queryFields.includes("type"));
    assert.ok(queryFields.includes("limit"));

    const lowStock = await createItem(app, ownerAuth, {
      name: "Sugar",
      unit: "g",
      reorderLevelMilli: 1000,
      openingStockMilli: 1000,
    });
    assert.equal(lowStock.stockStatus, "low");
    assert.equal(
      (
        await request(app)
          .get("/api/inventory/items?search=sugar&active=true")
          .set("Authorization", ownerAuth)
      ).body.items.length,
      1,
    );
  } finally {
    ctx.cleanup();
  }
});

test("recipes CRUD and order completion consumption deduct ingredients and respect guards", async () => {
  const ctx = await createInventoryContext();
  try {
    const { app, ownerAuth } = ctx;
    const chefAuth = await createUser(app, ownerAuth, "chef1", "chef");
    const cashierAuth = await createUser(app, ownerAuth, "cashier1", "cashier");

    const latteId = await createProduct(app, ownerAuth, "Latte");
    const teaId = await createProduct(app, ownerAuth, "Tea", 1000);
    const coffee = await createItem(app, ownerAuth, {
      name: "Coffee",
      unit: "g",
      openingStockMilli: 500000,
    });
    const milk = await createItem(app, ownerAuth, {
      name: "Milk",
      unit: "ml",
      openingStockMilli: 1000000,
    });
    const vanilla = await createItem(app, ownerAuth, { name: "Vanilla", unit: "ml" });

    assert.equal(
      (await request(app).get("/api/inventory/recipes").set("Authorization", cashierAuth)).status,
      403,
    );
    assert.equal(
      (
        await request(app)
          .put(`/api/inventory/recipes/${latteId}`)
          .set("Authorization", chefAuth)
          .send({ items: [] })
      ).status,
      403,
    );

    const saved = await request(app)
      .put(`/api/inventory/recipes/${latteId}`)
      .set("Authorization", ownerAuth)
      .send({
        items: [
          { itemId: coffee.id, quantityMilli: 18000 },
          { itemId: milk.id, quantityMilli: 150000 },
        ],
      });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.recipe.productId, latteId);
    assert.equal(saved.body.recipe.productName, "Latte");
    assert.equal(saved.body.recipe.productActive, true);
    assert.deepEqual(
      saved.body.recipe.lines.map((line: { itemName: string; quantityMilli: number }) => [
        line.itemName,
        line.quantityMilli,
      ]),
      [
        ["Coffee", 18000],
        ["Milk", 150000],
      ],
    );

    const listed = await request(app).get("/api/inventory/recipes").set("Authorization", chefAuth);
    assert.equal(listed.status, 200);
    assert.equal(listed.body.recipes.length, 1);
    assert.equal(listed.body.recipes[0].lines.length, 2);

    const unknownProduct = await request(app)
      .put("/api/inventory/recipes/missing")
      .set("Authorization", ownerAuth)
      .send({ items: [] });
    assert.equal(unknownProduct.status, 404);
    assert.equal(unknownProduct.body.error.code, "product_not_found");

    const unknownItem = await request(app)
      .put(`/api/inventory/recipes/${teaId}`)
      .set("Authorization", ownerAuth)
      .send({ items: [{ itemId: "missing", quantityMilli: 1000 }] });
    assert.equal(unknownItem.status, 400);
    assert.ok(
      unknownItem.body.error.issues.some(
        (issue: { field: string }) => issue.field === "items[0].itemId",
      ),
    );

    const duplicateItem = await request(app)
      .put(`/api/inventory/recipes/${teaId}`)
      .set("Authorization", ownerAuth)
      .send({
        items: [
          { itemId: milk.id, quantityMilli: 1000 },
          { itemId: milk.id, quantityMilli: 2000 },
        ],
      });
    assert.equal(duplicateItem.status, 400);

    const blockedItemDelete = await request(app)
      .delete(`/api/inventory/items/${vanilla.id}`)
      .set("Authorization", ownerAuth);
    assert.equal(blockedItemDelete.status, 200, "unused item deletes");

    const vanillaTwo = await createItem(app, ownerAuth, { name: "Vanilla Syrup", unit: "ml" });
    const teaRecipe = await request(app)
      .put(`/api/inventory/recipes/${teaId}`)
      .set("Authorization", ownerAuth)
      .send({ items: [{ itemId: vanillaTwo.id, quantityMilli: 10000 }] });
    assert.equal(teaRecipe.status, 200);
    const recipeDeleteGuard = await request(app)
      .delete(`/api/inventory/items/${vanillaTwo.id}`)
      .set("Authorization", ownerAuth);
    assert.equal(recipeDeleteGuard.status, 409);
    assert.equal(recipeDeleteGuard.body.error.code, "inventory_item_in_use");

    // Replacing a recipe overwrites previous lines; clearing removes them.
    const clearedTea = await request(app)
      .put(`/api/inventory/recipes/${teaId}`)
      .set("Authorization", ownerAuth)
      .send({ items: [] });
    assert.equal(clearedTea.status, 200);
    assert.deepEqual(clearedTea.body.recipe.lines, []);
    assert.equal(
      (
        await request(app)
          .delete(`/api/inventory/items/${vanillaTwo.id}`)
          .set("Authorization", ownerAuth)
      ).status,
      200,
    );

    const openOrder = await request(app)
      .post("/api/orders")
      .set("Authorization", ownerAuth)
      .send({ orderType: "takeaway" });
    assert.equal(openOrder.status, 201);
    const orderId = openOrder.body.order.id as string;
    for (const item of [
      { productId: latteId, quantity: 2 },
      { productId: teaId, quantity: 1 },
    ]) {
      const added = await request(app)
        .post(`/api/orders/${orderId}/items`)
        .set("Authorization", ownerAuth)
        .send(item);
      assert.equal(added.status, 201);
    }
    const methods = await request(app).get("/api/payment-methods").set("Authorization", ownerAuth);
    const cashId = methods.body.methods.find((method: { kind: string }) => method.kind === "cash")
      .id as string;

    const partial = await request(app)
      .post(`/api/orders/${orderId}/payments`)
      .set("Authorization", ownerAuth)
      .send({ methodId: cashId, amountMinor: 2000 });
    assert.equal(partial.status, 201);
    assert.equal(partial.body.order.status, "open");
    const beforeCompletion = await request(app)
      .get(`/api/inventory/items/${coffee.id}`)
      .set("Authorization", ownerAuth);
    assert.equal(beforeCompletion.body.item.stockMilli, 500000);
    const noUsageYet = await request(app)
      .get(`/api/inventory/movements?itemId=${coffee.id}&type=usage`)
      .set("Authorization", ownerAuth);
    assert.equal(noUsageYet.body.movements.length, 0);

    const paid = await request(app)
      .post(`/api/orders/${orderId}/payments`)
      .set("Authorization", ownerAuth)
      .send({ methodId: cashId, amountMinor: 4000 });
    assert.equal(paid.status, 201);
    assert.equal(paid.body.order.status, "completed");
    assert.equal(paid.body.order.totalMinor, 6000);

    const afterCompletion = await request(app)
      .get(`/api/inventory/items/${coffee.id}`)
      .set("Authorization", ownerAuth);
    assert.equal(afterCompletion.body.item.stockMilli, 464000);
    const milkAfter = await request(app)
      .get(`/api/inventory/items/${milk.id}`)
      .set("Authorization", ownerAuth);
    assert.equal(milkAfter.body.item.stockMilli, 700000);
    const usageMovements = await request(app)
      .get(`/api/inventory/movements?itemId=${coffee.id}&type=usage`)
      .set("Authorization", ownerAuth);
    assert.equal(usageMovements.body.movements.length, 1);
    assert.equal(usageMovements.body.movements[0].quantityDeltaMilli, -36000);
    assert.equal(usageMovements.body.movements[0].orderId, orderId);
    assert.equal(usageMovements.body.movements[0].note, "Order #1");

    const refund = await request(app)
      .post(`/api/orders/${orderId}/refunds`)
      .set("Authorization", ownerAuth)
      .send({ methodId: cashId, amountMinor: 1000 });
    assert.equal(refund.status, 201);
    const afterRefund = await request(app)
      .get(`/api/inventory/items/${coffee.id}`)
      .set("Authorization", ownerAuth);
    assert.equal(afterRefund.body.item.stockMilli, 464000);
    assert.equal(
      (
        await request(app)
          .get(`/api/inventory/movements?itemId=${coffee.id}&type=usage`)
          .set("Authorization", ownerAuth)
      ).body.movements.length,
      1,
    );

    // Zero-total completion also consumes recipe ingredients.
    const zeroOrder = await request(app)
      .post("/api/orders")
      .set("Authorization", ownerAuth)
      .send({ orderType: "takeaway" });
    const zeroOrderId = zeroOrder.body.order.id as string;
    assert.equal(
      (
        await request(app)
          .post(`/api/orders/${zeroOrderId}/items`)
          .set("Authorization", ownerAuth)
          .send({ productId: latteId })
      ).status,
      201,
    );
    const discounted = await request(app)
      .patch(`/api/orders/${zeroOrderId}`)
      .set("Authorization", ownerAuth)
      .send({ discount: { type: "percent", basisPoints: 10000 } });
    assert.equal(discounted.body.order.totalMinor, 0);
    const completedZero = await request(app)
      .post(`/api/orders/${zeroOrderId}/complete`)
      .set("Authorization", ownerAuth);
    assert.equal(completedZero.status, 200);
    assert.equal(completedZero.body.order.status, "completed");
    const coffeeAfterZero = await request(app)
      .get(`/api/inventory/items/${coffee.id}`)
      .set("Authorization", ownerAuth);
    assert.equal(coffeeAfterZero.body.item.stockMilli, 446000);
    const usageZero = await request(app)
      .get(`/api/inventory/movements?itemId=${coffee.id}&type=usage`)
      .set("Authorization", ownerAuth);
    assert.equal(usageZero.body.movements.length, 2);
    assert.equal(usageZero.body.movements[0].note, "Order #2");

    // Clearing the recipe stops future consumption.
    const clearLatte = await request(app)
      .put(`/api/inventory/recipes/${latteId}`)
      .set("Authorization", ownerAuth)
      .send({ items: [] });
    assert.equal(clearLatte.status, 200);
    const plainOrder = await request(app)
      .post("/api/orders")
      .set("Authorization", ownerAuth)
      .send({ orderType: "takeaway" });
    const plainOrderId = plainOrder.body.order.id as string;
    await request(app)
      .post(`/api/orders/${plainOrderId}/items`)
      .set("Authorization", ownerAuth)
      .send({ productId: latteId });
    const plainPaid = await request(app)
      .post(`/api/orders/${plainOrderId}/payments`)
      .set("Authorization", ownerAuth)
      .send({ methodId: cashId, amountMinor: 2500 });
    assert.equal(plainPaid.status, 201);
    assert.equal(plainPaid.body.order.status, "completed");
    const coffeeAfterPlain = await request(app)
      .get(`/api/inventory/items/${coffee.id}`)
      .set("Authorization", ownerAuth);
    assert.equal(coffeeAfterPlain.body.item.stockMilli, 446000);

    const actions = (
      ctx.database.prepare("SELECT action FROM audit_log ORDER BY id ASC").all() as Array<{
        action: string;
      }>
    ).map((row) => row.action);
    assert.ok(actions.includes("inventory.recipe_updated"));
    assert.ok(actions.includes("inventory.usage_recorded"));
  } finally {
    ctx.cleanup();
  }
});
