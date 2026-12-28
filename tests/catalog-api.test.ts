import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { Express } from "express";
import request from "supertest";
import sharp from "sharp";
import { createPosApp } from "../main/server";
import { loginAs, setupAndLogin, TEST_JWT_SECRET } from "./helpers/auth-fixtures";
import { createStaticFixture, createTestDatabase } from "./helpers/fixtures";

interface CatalogTestApp {
  app: Express;
  mediaDir: string;
  cleanup(): void;
}

function createCatalogTestApp(): CatalogTestApp {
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

  return {
    app,
    mediaDir,
    cleanup() {
      database.close();
      fs.rmSync(staticDir, { recursive: true, force: true });
    },
  };
}

function bearer(token: string): string {
  return `Bearer ${token}`;
}

test("categories, add-on groups, and add-ons support validated CRUD and audit", async () => {
  const { app, cleanup } = createCatalogTestApp();
  try {
    const session = await setupAndLogin(app);
    const auth = bearer(session.token);

    const emptyCategories = await request(app)
      .get("/api/catalog/categories")
      .set("Authorization", auth);
    assert.equal(emptyCategories.status, 200);
    assert.deepEqual(emptyCategories.body, { categories: [] });

    const createdCategory = await request(app)
      .post("/api/catalog/categories")
      .set("Authorization", auth)
      .send({ name: "  Coffee  ", sortOrder: 2 });
    assert.equal(createdCategory.status, 201);
    assert.equal(createdCategory.body.category.name, "Coffee");
    assert.equal(createdCategory.body.category.sortOrder, 2);
    assert.equal(createdCategory.body.category.active, true);
    const categoryId = createdCategory.body.category.id as string;

    const duplicateCategory = await request(app)
      .post("/api/catalog/categories")
      .set("Authorization", auth)
      .send({ name: "coffee" });
    assert.equal(duplicateCategory.status, 409);
    assert.equal(duplicateCategory.body.error.code, "category_name_taken");

    const invalidCategory = await request(app)
      .post("/api/catalog/categories")
      .set("Authorization", auth)
      .send({ name: "" });
    assert.equal(invalidCategory.status, 400);
    assert.equal(invalidCategory.body.error.code, "validation_error");

    const updatedCategory = await request(app)
      .patch(`/api/catalog/categories/${categoryId}`)
      .set("Authorization", auth)
      .send({ name: "Hot Coffee", active: false, sortOrder: 1 });
    assert.equal(updatedCategory.status, 200);
    assert.equal(updatedCategory.body.category.name, "Hot Coffee");
    assert.equal(updatedCategory.body.category.active, false);
    assert.equal(updatedCategory.body.category.sortOrder, 1);

    const createdGroup = await request(app)
      .post("/api/catalog/addon-groups")
      .set("Authorization", auth)
      .send({ name: "Milk", required: true, minSelections: 1, maxSelections: 2 });
    assert.equal(createdGroup.status, 201);
    assert.equal(createdGroup.body.group.required, true);
    assert.deepEqual(createdGroup.body.group.addons, []);
    const groupId = createdGroup.body.group.id as string;

    const invalidBounds = await request(app)
      .patch(`/api/catalog/addon-groups/${groupId}`)
      .set("Authorization", auth)
      .send({ maxSelections: 0 });
    assert.equal(invalidBounds.status, 400);
    assert.equal(invalidBounds.body.error.code, "validation_error");
    assert.deepEqual(
      invalidBounds.body.error.issues.map((issue: { field: string }) => issue.field),
      ["maxSelections"],
    );

    const updatedGroup = await request(app)
      .patch(`/api/catalog/addon-groups/${groupId}`)
      .set("Authorization", auth)
      .send({ description: "Choose milk", maxSelections: 1 });
    assert.equal(updatedGroup.status, 200);
    assert.equal(updatedGroup.body.group.description, "Choose milk");
    assert.equal(updatedGroup.body.group.maxSelections, 1);

    const createdAddon = await request(app)
      .post(`/api/catalog/addon-groups/${groupId}/addons`)
      .set("Authorization", auth)
      .send({ name: "Oat", priceMinor: 500 });
    assert.equal(createdAddon.status, 201);
    assert.equal(createdAddon.body.addon.priceMinor, 500);
    const addonId = createdAddon.body.addon.id as string;

    const invalidAddon = await request(app)
      .post(`/api/catalog/addon-groups/${groupId}/addons`)
      .set("Authorization", auth)
      .send({ name: "Bad", priceMinor: -1 });
    assert.equal(invalidAddon.status, 400);

    const updatedAddon = await request(app)
      .patch(`/api/catalog/addon-groups/${groupId}/addons/${addonId}`)
      .set("Authorization", auth)
      .send({ priceMinor: 600, active: false });
    assert.equal(updatedAddon.status, 200);
    assert.equal(updatedAddon.body.addon.priceMinor, 600);
    assert.equal(updatedAddon.body.addon.active, false);

    const groups = await request(app).get("/api/catalog/addon-groups").set("Authorization", auth);
    assert.equal(groups.body.groups.length, 1);
    assert.equal(groups.body.groups[0].addons[0].name, "Oat");

    const deletedAddon = await request(app)
      .delete(`/api/catalog/addon-groups/${groupId}/addons/${addonId}`)
      .set("Authorization", auth);
    assert.equal(deletedAddon.status, 200);
    assert.equal(
      (await request(app).get("/api/catalog/addon-groups").set("Authorization", auth)).body
        .groups[0].addons.length,
      0,
    );

    assert.equal(
      (await request(app).delete(`/api/catalog/addon-groups/${groupId}`).set("Authorization", auth))
        .status,
      200,
    );
    assert.equal(
      (
        await request(app)
          .delete(`/api/catalog/categories/${categoryId}`)
          .set("Authorization", auth)
      ).status,
      200,
    );

    const audit = await request(app).get("/api/audit?limit=50").set("Authorization", auth);
    const actions = audit.body.events.map((event: { action: string }) => event.action);
    for (const action of [
      "category.created",
      "category.updated",
      "category.deleted",
      "addon_group.created",
      "addon_group.updated",
      "addon_group.deleted",
      "addon.created",
      "addon.updated",
      "addon.deleted",
    ]) {
      assert.ok(actions.includes(action), action);
    }
  } finally {
    cleanup();
  }
});

test("products, variants, add-on assignments, filters, and deletes work together", async () => {
  const { app, cleanup } = createCatalogTestApp();
  try {
    const session = await setupAndLogin(app);
    const auth = bearer(session.token);

    const category = await request(app)
      .post("/api/catalog/categories")
      .set("Authorization", auth)
      .send({ name: "Coffee" });
    const categoryId = category.body.category.id as string;

    const group = await request(app)
      .post("/api/catalog/addon-groups")
      .set("Authorization", auth)
      .send({ name: "Milk" });
    const groupId = group.body.group.id as string;

    const created = await request(app)
      .post("/api/catalog/products")
      .set("Authorization", auth)
      .send({
        name: "Espresso",
        description: "Strong",
        sku: "ESP-1",
        categoryId,
        priceMinor: 1500,
        sortOrder: 2,
      });
    assert.equal(created.status, 201);
    assert.equal(created.body.product.name, "Espresso");
    assert.deepEqual(created.body.product.variants, []);
    assert.deepEqual(created.body.product.addonGroupIds, []);
    assert.equal(created.body.product.imageUrl, null);
    const espressoId = created.body.product.id as string;

    const invalidCategory = await request(app)
      .post("/api/catalog/products")
      .set("Authorization", auth)
      .send({ name: "Bad", categoryId: "missing", priceMinor: 100 });
    assert.equal(invalidCategory.status, 400);
    assert.equal(invalidCategory.body.error.code, "validation_error");

    const latte = await request(app).post("/api/catalog/products").set("Authorization", auth).send({
      name: "Latte",
      categoryId,
      priceMinor: 2000,
      sortOrder: 1,
      active: false,
    });
    const latteId = latte.body.product.id as string;
    const tea = await request(app)
      .post("/api/catalog/products")
      .set("Authorization", auth)
      .send({ name: "Tea", priceMinor: 1000, sortOrder: 3 });
    const teaId = tea.body.product.id as string;
    assert.ok(latteId && teaId);

    const all = await request(app).get("/api/catalog/products").set("Authorization", auth);
    assert.deepEqual(
      all.body.products.map((product: { name: string }) => product.name),
      ["Latte", "Espresso", "Tea"],
    );

    for (const [query, expected] of [
      ["search=esp", ["Espresso"]],
      ["search=ESP-1", ["Espresso"]],
      ["search=latte", ["Latte"]],
      [`categoryId=${categoryId}`, ["Latte", "Espresso"]],
      ["active=true", ["Espresso", "Tea"]],
      ["active=false", ["Latte"]],
    ] as const) {
      const response = await request(app)
        .get(`/api/catalog/products?${query}`)
        .set("Authorization", auth);
      assert.equal(response.status, 200, query);
      assert.deepEqual(
        response.body.products.map((product: { name: string }) => product.name),
        expected,
        query,
      );
    }

    const invalidQuery = await request(app)
      .get("/api/catalog/products?active=maybe")
      .set("Authorization", auth);
    assert.equal(invalidQuery.status, 400);
    assert.equal(invalidQuery.body.error.code, "validation_error");

    const patched = await request(app)
      .patch(`/api/catalog/products/${espressoId}`)
      .set("Authorization", auth)
      .send({ priceMinor: 1800, active: false, description: "Double shot" });
    assert.equal(patched.status, 200);
    assert.equal(patched.body.product.priceMinor, 1800);
    assert.equal(patched.body.product.active, false);
    assert.equal(patched.body.product.description, "Double shot");

    const missingProduct = await request(app)
      .patch("/api/catalog/products/missing")
      .set("Authorization", auth)
      .send({ name: "Nope" });
    assert.equal(missingProduct.status, 404);
    assert.equal(missingProduct.body.error.code, "product_not_found");

    const largeVariant = await request(app)
      .post(`/api/catalog/products/${espressoId}/variants`)
      .set("Authorization", auth)
      .send({ name: "Large", priceMinor: 2200, sortOrder: 2 });
    assert.equal(largeVariant.status, 201);
    const smallVariant = await request(app)
      .post(`/api/catalog/products/${espressoId}/variants`)
      .set("Authorization", auth)
      .send({ name: "Small", priceMinor: 1200, sortOrder: 1 });
    assert.equal(smallVariant.status, 201);

    const productWithVariants = await request(app)
      .get(`/api/catalog/products/${espressoId}`)
      .set("Authorization", auth);
    assert.deepEqual(
      productWithVariants.body.product.variants.map((variant: { name: string }) => variant.name),
      ["Small", "Large"],
    );

    const updatedVariant = await request(app)
      .patch(`/api/catalog/products/${espressoId}/variants/${largeVariant.body.variant.id}`)
      .set("Authorization", auth)
      .send({ priceMinor: 2400, active: false });
    assert.equal(updatedVariant.status, 200);
    assert.equal(updatedVariant.body.variant.priceMinor, 2400);
    assert.equal(updatedVariant.body.variant.active, false);

    assert.equal(
      (
        await request(app)
          .delete(`/api/catalog/products/${espressoId}/variants/${smallVariant.body.variant.id}`)
          .set("Authorization", auth)
      ).status,
      200,
    );
    const wrongVariant = await request(app)
      .patch(`/api/catalog/products/${latteId}/variants/${largeVariant.body.variant.id}`)
      .set("Authorization", auth)
      .send({ priceMinor: 1 });
    assert.equal(wrongVariant.status, 404);
    assert.equal(wrongVariant.body.error.code, "variant_not_found");

    const assigned = await request(app)
      .put(`/api/catalog/products/${latteId}/addon-groups`)
      .set("Authorization", auth)
      .send({ addonGroupIds: [groupId] });
    assert.equal(assigned.status, 200);
    assert.deepEqual(assigned.body.product.addonGroupIds, [groupId]);

    const invalidAssignment = await request(app)
      .put(`/api/catalog/products/${latteId}/addon-groups`)
      .set("Authorization", auth)
      .send({ addonGroupIds: ["missing"] });
    assert.equal(invalidAssignment.status, 400);
    assert.equal(invalidAssignment.body.error.code, "validation_error");

    const deleteGroup = await request(app)
      .delete(`/api/catalog/addon-groups/${groupId}`)
      .set("Authorization", auth);
    assert.equal(deleteGroup.status, 200);
    const afterGroupDelete = await request(app)
      .get(`/api/catalog/products/${latteId}`)
      .set("Authorization", auth);
    assert.deepEqual(afterGroupDelete.body.product.addonGroupIds, []);

    const deleteCategory = await request(app)
      .delete(`/api/catalog/categories/${categoryId}`)
      .set("Authorization", auth);
    assert.equal(deleteCategory.status, 200);
    const afterCategoryDelete = await request(app)
      .get(`/api/catalog/products/${latteId}`)
      .set("Authorization", auth);
    assert.equal(afterCategoryDelete.body.product.categoryId, null);

    assert.equal(
      (await request(app).delete(`/api/catalog/products/${espressoId}`).set("Authorization", auth))
        .status,
      200,
    );
    assert.equal(
      (await request(app).get(`/api/catalog/products/${espressoId}`).set("Authorization", auth))
        .status,
      404,
    );
  } finally {
    cleanup();
  }
});

test("catalog permissions distinguish view access from management access", async () => {
  const { app, cleanup } = createCatalogTestApp();
  try {
    const owner = await setupAndLogin(app);
    const ownerAuth = bearer(owner.token);
    const product = await request(app)
      .post("/api/catalog/products")
      .set("Authorization", ownerAuth)
      .send({ name: "Water", priceMinor: 100 });
    const productId = product.body.product.id as string;

    assert.equal((await request(app).get("/api/catalog/products")).status, 401);

    const cashier = await request(app).post("/api/users").set("Authorization", ownerAuth).send({
      username: "cashier1",
      displayName: "Cashier",
      role: "cashier",
      password: "CashierPass1",
    });
    assert.equal(cashier.status, 201);
    const cashierSession = await loginAs(app, "cashier1", "CashierPass1");
    const cashierAuth = bearer(cashierSession.token);

    for (const endpoint of [
      "/api/catalog/categories",
      "/api/catalog/addon-groups",
      "/api/catalog/products",
      "/api/catalog/categories/export",
      "/api/catalog/addon-groups/export",
      "/api/catalog/products/export",
    ]) {
      const response = await request(app).get(endpoint).set("Authorization", cashierAuth);
      assert.equal(response.status, 200, endpoint);
    }

    const forbiddenRequests = [
      request(app).post("/api/catalog/categories").send({ name: "Nope" }),
      request(app).post("/api/catalog/addon-groups").send({ name: "Nope" }),
      request(app).post("/api/catalog/products").send({ name: "Nope", priceMinor: 1 }),
      request(app).patch(`/api/catalog/products/${productId}`).send({ name: "Nope" }),
      request(app).delete(`/api/catalog/products/${productId}`),
      request(app)
        .post(`/api/catalog/products/${productId}/variants`)
        .send({ name: "Nope", priceMinor: 1 }),
      request(app)
        .put(`/api/catalog/products/${productId}/addon-groups`)
        .send({ addonGroupIds: [] }),
      request(app).put(`/api/catalog/products/${productId}/image`).send({ dataUrl: "x" }),
      request(app).post("/api/catalog/categories/import").send({ csv: "name,sortOrder,active\n" }),
      request(app).post("/api/catalog/products/import").send({ csv: "x" }),
    ];
    for (const pending of forbiddenRequests) {
      const response = await pending.set("Authorization", cashierAuth);
      assert.equal(response.status, 403);
      assert.equal(response.body.error.code, "forbidden");
    }
  } finally {
    cleanup();
  }
});

test("product images are validated, resized to WebP, served, replaced, and cleaned up", async () => {
  const { app, mediaDir, cleanup } = createCatalogTestApp();
  try {
    const session = await setupAndLogin(app);
    const auth = bearer(session.token);
    const product = await request(app)
      .post("/api/catalog/products")
      .set("Authorization", auth)
      .send({ name: "Mocha", priceMinor: 2200 });
    const productId = product.body.product.id as string;

    const firstPng = await sharp({
      create: {
        width: 400,
        height: 300,
        channels: 4,
        background: { r: 76, g: 90, b: 200, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    const firstUpload = await request(app)
      .put(`/api/catalog/products/${productId}/image`)
      .set("Authorization", auth)
      .send({ dataUrl: `data:image/png;base64,${firstPng.toString("base64")}` });
    assert.equal(firstUpload.status, 200);
    const firstImageUrl = firstUpload.body.product.imageUrl as string;
    assert.match(firstImageUrl, /^\/media\/products\/[0-9a-f-]+\.webp$/);

    const firstFile = path.join(mediaDir, "products", path.basename(firstImageUrl));
    assert.equal(fs.existsSync(firstFile), true);
    const metadata = await sharp(firstFile).metadata();
    assert.equal(metadata.format, "webp");
    assert.equal(metadata.width, 400);
    assert.equal(metadata.height, 300);

    const served = await request(app).get(firstImageUrl);
    assert.equal(served.status, 200);
    assert.match(String(served.headers["content-type"]), /image\/webp/);
    assert.ok(Number(served.headers["content-length"]) > 0);

    const secondPng = await sharp({
      create: {
        width: 120,
        height: 80,
        channels: 4,
        background: { r: 200, g: 90, b: 76, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    const secondUpload = await request(app)
      .put(`/api/catalog/products/${productId}/image`)
      .set("Authorization", auth)
      .send({ dataUrl: `data:image/png;base64,${secondPng.toString("base64")}` });
    assert.equal(secondUpload.status, 200);
    const secondImageUrl = secondUpload.body.product.imageUrl as string;
    assert.notEqual(secondImageUrl, firstImageUrl);
    assert.equal(fs.existsSync(firstFile), false);
    const secondFile = path.join(mediaDir, "products", path.basename(secondImageUrl));
    assert.equal(fs.existsSync(secondFile), true);

    const invalidImage = await request(app)
      .put(`/api/catalog/products/${productId}/image`)
      .set("Authorization", auth)
      .send({ dataUrl: `data:image/png;base64,${Buffer.from("not an image").toString("base64")}` });
    assert.equal(invalidImage.status, 400);
    assert.equal(invalidImage.body.error.code, "validation_error");
    assert.equal(invalidImage.body.error.issues[0].field, "dataUrl");
    assert.equal(fs.existsSync(secondFile), true);

    const removed = await request(app)
      .delete(`/api/catalog/products/${productId}/image`)
      .set("Authorization", auth);
    assert.equal(removed.status, 200);
    assert.equal(removed.body.product.imageUrl, null);
    assert.equal(fs.existsSync(secondFile), false);

    const thirdUpload = await request(app)
      .put(`/api/catalog/products/${productId}/image`)
      .set("Authorization", auth)
      .send({ dataUrl: `data:image/png;base64,${secondPng.toString("base64")}` });
    const thirdFile = path.join(
      mediaDir,
      "products",
      path.basename(thirdUpload.body.product.imageUrl as string),
    );
    assert.equal(fs.existsSync(thirdFile), true);
    assert.equal(
      (await request(app).delete(`/api/catalog/products/${productId}`).set("Authorization", auth))
        .status,
      200,
    );
    assert.equal(fs.existsSync(thirdFile), false);
  } finally {
    cleanup();
  }
});

test("catalog CSV export/import round-trips and rejects invalid files without partial writes", async () => {
  const source = createCatalogTestApp();
  const target = createCatalogTestApp();
  try {
    const sourceSession = await setupAndLogin(source.app);
    const sourceAuth = bearer(sourceSession.token);

    const coffee = await request(source.app)
      .post("/api/catalog/categories")
      .set("Authorization", sourceAuth)
      .send({ name: "Coffee", sortOrder: 1 });
    const tea = await request(source.app)
      .post("/api/catalog/categories")
      .set("Authorization", sourceAuth)
      .send({ name: "Tea", sortOrder: 2, active: false });
    assert.equal(coffee.status, 201);
    assert.equal(tea.status, 201);

    const milk = await request(source.app)
      .post("/api/catalog/addon-groups")
      .set("Authorization", sourceAuth)
      .send({
        name: "Milk",
        description: "Choose milk",
        required: true,
        minSelections: 1,
        maxSelections: 1,
        sortOrder: 1,
      });
    const milkId = milk.body.group.id as string;
    assert.equal(
      (
        await request(source.app)
          .post(`/api/catalog/addon-groups/${milkId}/addons`)
          .set("Authorization", sourceAuth)
          .send({ name: "Oat", priceMinor: 500, sortOrder: 1 })
      ).status,
      201,
    );
    assert.equal(
      (
        await request(source.app)
          .post(`/api/catalog/addon-groups/${milkId}/addons`)
          .set("Authorization", sourceAuth)
          .send({ name: "Whole", priceMinor: 0, sortOrder: 2, active: false })
      ).status,
      201,
    );
    const extras = await request(source.app)
      .post("/api/catalog/addon-groups")
      .set("Authorization", sourceAuth)
      .send({ name: "Extras", sortOrder: 2 });
    const extrasId = extras.body.group.id as string;

    const espresso = await request(source.app)
      .post("/api/catalog/products")
      .set("Authorization", sourceAuth)
      .send({
        name: "Espresso",
        description: "Double shot",
        sku: "ESP-1",
        categoryId: coffee.body.category.id,
        priceMinor: 1500,
        sortOrder: 1,
      });
    const espressoId = espresso.body.product.id as string;
    assert.equal(
      (
        await request(source.app)
          .post(`/api/catalog/products/${espressoId}/variants`)
          .set("Authorization", sourceAuth)
          .send({ name: "Small", priceMinor: 1200, sortOrder: 1 })
      ).status,
      201,
    );
    assert.equal(
      (
        await request(source.app)
          .post(`/api/catalog/products/${espressoId}/variants`)
          .set("Authorization", sourceAuth)
          .send({ name: "Large", priceMinor: 1800, sortOrder: 2, active: false })
      ).status,
      201,
    );
    assert.equal(
      (
        await request(source.app)
          .put(`/api/catalog/products/${espressoId}/addon-groups`)
          .set("Authorization", sourceAuth)
          .send({ addonGroupIds: [milkId, extrasId] })
      ).status,
      200,
    );
    assert.equal(
      (
        await request(source.app)
          .post("/api/catalog/products")
          .set("Authorization", sourceAuth)
          .send({
            name: "Tea Pot",
            categoryId: tea.body.category.id,
            priceMinor: 900,
            sortOrder: 2,
          })
      ).status,
      201,
    );

    const sourceCategories = await request(source.app)
      .get("/api/catalog/categories/export")
      .set("Authorization", sourceAuth);
    const sourceGroups = await request(source.app)
      .get("/api/catalog/addon-groups/export")
      .set("Authorization", sourceAuth);
    const sourceProducts = await request(source.app)
      .get("/api/catalog/products/export")
      .set("Authorization", sourceAuth);
    assert.equal(sourceCategories.status, 200);
    assert.equal(sourceGroups.status, 200);
    assert.equal(sourceProducts.status, 200);
    assert.match(sourceCategories.body.csv, /^name,sortOrder,active\r\n/);
    assert.match(
      sourceGroups.body.csv,
      /^name,description,required,minSelections,maxSelections,sortOrder,active,addons\r\n/,
    );
    assert.match(
      sourceProducts.body.csv,
      /^name,description,sku,category,priceMinor,sortOrder,active,variants,addonGroups\r\n/,
    );

    const targetSession = await setupAndLogin(target.app);
    const targetAuth = bearer(targetSession.token);

    const badHeader = await request(target.app)
      .post("/api/catalog/categories/import")
      .set("Authorization", targetAuth)
      .send({ csv: "wrong,header\r\nx,y\r\n" });
    assert.equal(badHeader.status, 400);
    assert.equal(badHeader.body.error.code, "validation_error");

    const categoriesImport = await request(target.app)
      .post("/api/catalog/categories/import")
      .set("Authorization", targetAuth)
      .send({ csv: sourceCategories.body.csv });
    assert.equal(categoriesImport.status, 200);
    assert.deepEqual(categoriesImport.body.result, { created: 2, updated: 0 });

    const reimportCategories = await request(target.app)
      .post("/api/catalog/categories/import")
      .set("Authorization", targetAuth)
      .send({ csv: sourceCategories.body.csv });
    assert.deepEqual(reimportCategories.body.result, { created: 0, updated: 2 });

    const groupsImport = await request(target.app)
      .post("/api/catalog/addon-groups/import")
      .set("Authorization", targetAuth)
      .send({ csv: sourceGroups.body.csv });
    assert.equal(groupsImport.status, 200);
    assert.deepEqual(groupsImport.body.result, { created: 2, updated: 0 });

    const productsImport = await request(target.app)
      .post("/api/catalog/products/import")
      .set("Authorization", targetAuth)
      .send({ csv: sourceProducts.body.csv });
    assert.equal(productsImport.status, 200);
    assert.deepEqual(productsImport.body.result, { created: 2, updated: 0 });

    const targetCategories = await request(target.app)
      .get("/api/catalog/categories/export")
      .set("Authorization", targetAuth);
    const targetGroups = await request(target.app)
      .get("/api/catalog/addon-groups/export")
      .set("Authorization", targetAuth);
    const targetProducts = await request(target.app)
      .get("/api/catalog/products/export")
      .set("Authorization", targetAuth);
    assert.equal(targetCategories.body.csv, sourceCategories.body.csv);
    assert.equal(targetGroups.body.csv, sourceGroups.body.csv);
    assert.equal(targetProducts.body.csv, sourceProducts.body.csv);

    const targetProductsList = await request(target.app)
      .get("/api/catalog/products")
      .set("Authorization", targetAuth);
    const importedEspresso = targetProductsList.body.products.find(
      (product: { name: string }) => product.name === "Espresso",
    );
    assert.equal(importedEspresso.variants.length, 2);
    assert.equal(importedEspresso.addonGroupIds.length, 2);

    const badProductCsv = [
      "name,description,sku,category,priceMinor,sortOrder,active,variants,addonGroups",
      "Bad Product,,,Unknown Category,100,0,true,[],[]",
    ].join("\r\n");
    const invalidProducts = await request(target.app)
      .post("/api/catalog/products/import")
      .set("Authorization", targetAuth)
      .send({ csv: badProductCsv });
    assert.equal(invalidProducts.status, 400);
    assert.equal(invalidProducts.body.error.code, "validation_error");
    assert.equal(invalidProducts.body.error.issues[0].field, "row 2 category");
    const afterInvalidImport = await request(target.app)
      .get("/api/catalog/products")
      .set("Authorization", targetAuth);
    assert.equal(afterInvalidImport.body.products.length, 2);

    const badGroupCsv = [
      "name,description,required,minSelections,maxSelections,sortOrder,active,addons",
      "Broken,,false,0,,0,true,not-json",
    ].join("\r\n");
    const invalidGroupImport = await request(target.app)
      .post("/api/catalog/addon-groups/import")
      .set("Authorization", targetAuth)
      .send({ csv: badGroupCsv });
    assert.equal(invalidGroupImport.status, 400);
    assert.equal(invalidGroupImport.body.error.issues[0].field, "row 2 addons");

    const duplicateCategoryCsv = "name,sortOrder,active\r\nCoffee,1,true\r\ncoffee,1,true\r\n";
    const duplicateImport = await request(target.app)
      .post("/api/catalog/categories/import")
      .set("Authorization", targetAuth)
      .send({ csv: duplicateCategoryCsv });
    assert.equal(duplicateImport.status, 400);
    assert.equal(duplicateImport.body.error.issues[0].field, "row 3 name");
  } finally {
    source.cleanup();
    target.cleanup();
  }
});
