import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import request from "supertest";
import { createPosApp } from "../main/server";
import { loginAs, setupAndLogin, TEST_JWT_SECRET } from "./helpers/auth-fixtures";
import { createStaticFixture, createTestDatabase } from "./helpers/fixtures";

test("store profile is readable by any authenticated role and reflects settings updates", async () => {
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
    const owner = await setupAndLogin(app, { storeName: "7aseb Cafe", currency: "SAR" });
    const ownerAuth = `Bearer ${owner.token}`;

    assert.equal((await request(app).get("/api/store/profile")).status, 401);

    const created = await request(app)
      .post("/api/users")
      .set("Authorization", ownerAuth)
      .send({ username: "chef1", displayName: "Chef", role: "chef", password: "ChefPass123" });
    assert.equal(created.status, 201);
    const chef = await loginAs(app, "chef1", "ChefPass123");

    const asChef = await request(app)
      .get("/api/store/profile")
      .set("Authorization", `Bearer ${chef.token}`);
    assert.equal(asChef.status, 200);
    assert.deepEqual(asChef.body.profile, {
      storeName: "7aseb Cafe",
      currency: "SAR",
      locale: "ar",
      timezone: "Africa/Cairo",
      taxEnabled: false,
      taxRate: 0,
    });

    assert.equal(
      (
        await request(app)
          .patch("/api/settings")
          .set("Authorization", ownerAuth)
          .send({ storeName: "New Name", taxEnabled: true, taxRate: 15 })
      ).status,
      200,
    );
    const updated = await request(app).get("/api/store/profile").set("Authorization", ownerAuth);
    assert.equal(updated.body.profile.storeName, "New Name");
    assert.equal(updated.body.profile.taxEnabled, true);
    assert.equal(updated.body.profile.taxRate, 15);
  } finally {
    database.close();
    fs.rmSync(staticDir, { recursive: true, force: true });
  }
});
