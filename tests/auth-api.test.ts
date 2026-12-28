import assert from "node:assert/strict";
import type { Express } from "express";
import fs from "node:fs";
import path from "node:path";
import request from "supertest";
import test from "node:test";
import type { SqliteDatabase } from "../main/db";
import { createPosApp } from "../main/server";
import {
  DEFAULT_SETUP_PAYLOAD,
  loginAs,
  setupAndLogin,
  TEST_JWT_SECRET,
} from "./helpers/auth-fixtures";
import { createStaticFixture, createTestDatabase } from "./helpers/fixtures";

interface TestApp {
  app: Express;
  database: SqliteDatabase;
  cleanup(): void;
}

function createAuthApp(): TestApp {
  const staticDir = createStaticFixture();
  const database = createTestDatabase();
  const app = createPosApp({
    staticDir,
    mediaDir: path.join(staticDir, "media"),
    database,
    jwtSecret: TEST_JWT_SECRET,
    version: "1.0.0",
  });

  return {
    app,
    database,
    cleanup() {
      database.close();
      fs.rmSync(staticDir, { recursive: true, force: true });
    },
  };
}

function bearer(token: string): string {
  return `Bearer ${token}`;
}

test("auth setup, validation, login, me, and logout session invalidation", async () => {
  const { app, cleanup } = createAuthApp();
  try {
    const initialStatus = await request(app).get("/api/auth/status");
    assert.equal(initialStatus.status, 200);
    assert.deepEqual(initialStatus.body, { setupCompleted: false });

    const invalidSetup = await request(app)
      .post("/api/auth/setup")
      .send({ storeName: "Incomplete" });
    assert.equal(invalidSetup.status, 400);
    assert.equal(invalidSetup.body.error.code, "validation_error");
    assert.ok(invalidSetup.body.error.issues.length > 1);

    const setup = await request(app).post("/api/auth/setup").send(DEFAULT_SETUP_PAYLOAD);
    assert.equal(setup.status, 201);
    assert.equal(setup.body.user.username, "owner");
    assert.equal(setup.body.user.role, "owner");
    assert.equal(setup.body.user.hasPin, true);
    assert.equal(setup.body.settings.storeName, DEFAULT_SETUP_PAYLOAD.storeName);
    assert.equal(setup.body.settings.setupCompleted, true);
    assert.equal("password_hash" in setup.body.user, false);

    const completedStatus = await request(app).get("/api/auth/status");
    assert.deepEqual(completedStatus.body, { setupCompleted: true });

    const duplicateSetup = await request(app).post("/api/auth/setup").send(DEFAULT_SETUP_PAYLOAD);
    assert.equal(duplicateSetup.status, 409);
    assert.equal(duplicateSetup.body.error.code, "setup_already_completed");

    const badLogin = await request(app)
      .post("/api/auth/login")
      .send({ username: "owner", password: "WrongPassword1" });
    assert.equal(badLogin.status, 401);
    assert.equal(badLogin.body.error.code, "invalid_credentials");

    const login = await request(app)
      .post("/api/auth/login")
      .send({ username: "owner", password: DEFAULT_SETUP_PAYLOAD.password });
    assert.equal(login.status, 200);
    assert.equal(typeof login.body.token, "string");
    assert.equal(typeof login.body.expiresAt, "string");
    assert.equal(login.body.user.id, setup.body.user.id);
    assert.ok(login.body.permissions.includes("staff.manage"));
    assert.ok(login.body.permissions.includes("masterPin.manage"));

    const noAuth = await request(app).get("/api/auth/me");
    assert.equal(noAuth.status, 401);
    assert.equal(noAuth.body.error.code, "unauthenticated");

    const badToken = await request(app)
      .get("/api/auth/me")
      .set("Authorization", "Bearer not-a-token");
    assert.equal(badToken.status, 401);
    assert.equal(badToken.body.error.code, "invalid_session");

    const me = await request(app)
      .get("/api/auth/me")
      .set("Authorization", bearer(login.body.token));
    assert.equal(me.status, 200);
    assert.deepEqual(me.body.user, login.body.user);
    assert.equal(me.body.session.expiresAt, login.body.expiresAt);

    const logout = await request(app)
      .post("/api/auth/logout")
      .set("Authorization", bearer(login.body.token));
    assert.equal(logout.status, 200);
    assert.deepEqual(logout.body, { ok: true });

    const afterLogout = await request(app)
      .get("/api/auth/me")
      .set("Authorization", bearer(login.body.token));
    assert.equal(afterLogout.status, 401);
    assert.equal(afterLogout.body.error.code, "invalid_session");
  } finally {
    cleanup();
  }
});

test("owner creates staff while manager and cashier permissions are enforced per route", async () => {
  const { app, cleanup } = createAuthApp();
  try {
    const ownerSession = await setupAndLogin(app);
    const ownerAuth = bearer(ownerSession.token);

    const createdCashier = await request(app)
      .post("/api/users")
      .set("Authorization", ownerAuth)
      .send({
        username: "cashier1",
        displayName: "Cashier One",
        role: "cashier",
        password: "CashierPass1",
        pin: "5678",
      });
    assert.equal(createdCashier.status, 201);
    assert.equal(createdCashier.body.user.role, "cashier");
    assert.equal(createdCashier.body.user.hasPin, true);
    assert.equal("password_hash" in createdCashier.body.user, false);

    const duplicate = await request(app).post("/api/users").set("Authorization", ownerAuth).send({
      username: "cashier1",
      displayName: "Duplicate",
      role: "cashier",
      password: "CashierPass1",
    });
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.body.error.code, "username_taken");

    const cashierSession = await loginAs(app, "cashier1", "CashierPass1");
    const cashierAuth = bearer(cashierSession.token);

    for (const [method, endpoint] of [
      ["get", "/api/settings"],
      ["patch", "/api/settings"],
      ["get", "/api/users"],
      ["post", "/api/users"],
      ["get", "/api/audit"],
    ] as const) {
      const response = await request(app)[method](endpoint).set("Authorization", cashierAuth);
      assert.equal(response.status, 403, `${method} ${endpoint}`);
      assert.equal(response.body.error.code, "forbidden");
    }

    const createdManager = await request(app)
      .post("/api/users")
      .set("Authorization", ownerAuth)
      .send({
        username: "manager1",
        displayName: "Manager One",
        role: "manager",
        password: "ManagerPass1",
      });
    assert.equal(createdManager.status, 201);

    const managerSession = await loginAs(app, "manager1", "ManagerPass1");
    const managerAuth = bearer(managerSession.token);

    const managerSettings = await request(app)
      .get("/api/settings")
      .set("Authorization", managerAuth);
    assert.equal(managerSettings.status, 200);
    const managerSettingsPatch = await request(app)
      .patch("/api/settings")
      .set("Authorization", managerAuth)
      .send({ storeName: "Manager Attempt" });
    assert.equal(managerSettingsPatch.status, 403);
    const managerUsers = await request(app).get("/api/users").set("Authorization", managerAuth);
    assert.equal(managerUsers.status, 200);
    assert.equal(managerUsers.body.users.length, 3);
    assert.equal(
      managerUsers.body.users.some((user: { password_hash?: string }) => "password_hash" in user),
      false,
    );
    const managerCreateUser = await request(app)
      .post("/api/users")
      .set("Authorization", managerAuth)
      .send({
        username: "chef1",
        displayName: "Chef One",
        role: "chef",
        password: "ChefPass123",
      });
    assert.equal(managerCreateUser.status, 403);
    assert.equal(
      (await request(app).get("/api/audit").set("Authorization", managerAuth)).status,
      200,
    );

    const ownerSettings = await request(app)
      .patch("/api/settings")
      .set("Authorization", ownerAuth)
      .set("X-Operation-Id", "settings-audit-op")
      .send({ taxEnabled: true, taxRate: 14 });
    assert.equal(ownerSettings.status, 200);
    assert.equal(ownerSettings.body.settings.taxEnabled, true);
    assert.equal(ownerSettings.body.settings.taxRate, 14);

    const audit = await request(app).get("/api/audit?limit=20").set("Authorization", ownerAuth);
    assert.equal(audit.status, 200);
    const actions = audit.body.events.map((event: { action: string }) => event.action);
    assert.ok(actions.includes("setup.completed"));
    assert.ok(actions.includes("user.created"));
    assert.ok(actions.includes("auth.login"));
    assert.ok(actions.includes("settings.updated"));
    const settingsEvent = audit.body.events.find(
      (event: { action: string }) => event.action === "settings.updated",
    );
    assert.equal(settingsEvent.actor.username, "owner");
    assert.deepEqual(settingsEvent.metadata.changed, ["taxEnabled", "taxRate"]);
    assert.equal(settingsEvent.operationId, "settings-audit-op");
  } finally {
    cleanup();
  }
});

test("quick switch, master PIN controls, and audit pagination work", async () => {
  const { app, cleanup } = createAuthApp();
  try {
    const ownerSession = await setupAndLogin(app);
    const ownerAuth = bearer(ownerSession.token);

    const profiles = await request(app).get("/api/auth/quick-switch/users");
    assert.equal(profiles.status, 200);
    assert.deepEqual(profiles.body.users, [
      { id: ownerSession.user.id, displayName: "Owner", role: "owner" },
    ]);

    const cashier = await request(app).post("/api/users").set("Authorization", ownerAuth).send({
      username: "cashier1",
      displayName: "Cashier One",
      role: "cashier",
      password: "CashierPass1",
      pin: "5678",
    });
    assert.equal(cashier.status, 201);

    const switched = await request(app)
      .post("/api/auth/quick-switch")
      .send({ userId: cashier.body.user.id, pin: "5678" });
    assert.equal(switched.status, 200);
    assert.equal(switched.body.user.username, "cashier1");

    const wrongPin = await request(app)
      .post("/api/auth/quick-switch")
      .send({ userId: cashier.body.user.id, pin: "0000" });
    assert.equal(wrongPin.status, 401);
    assert.equal(wrongPin.body.error.code, "invalid_credentials");

    const cashierMasterPin = await request(app)
      .put("/api/auth/master-pin")
      .set("Authorization", bearer(switched.body.token))
      .send({ pin: "9999" });
    assert.equal(cashierMasterPin.status, 403);

    const verifyBeforeSet = await request(app)
      .post("/api/auth/master-pin/verify")
      .set("Authorization", ownerAuth)
      .send({ pin: "9999" });
    assert.equal(verifyBeforeSet.status, 409);
    assert.equal(verifyBeforeSet.body.error.code, "master_pin_not_set");

    const setMasterPin = await request(app)
      .put("/api/auth/master-pin")
      .set("Authorization", ownerAuth)
      .send({ pin: "9999" });
    assert.equal(setMasterPin.status, 200);

    assert.equal(
      (
        await request(app)
          .post("/api/auth/master-pin/verify")
          .set("Authorization", ownerAuth)
          .send({ pin: "9999" })
      ).status,
      200,
    );
    const wrongMasterPin = await request(app)
      .post("/api/auth/master-pin/verify")
      .set("Authorization", ownerAuth)
      .send({ pin: "1111" });
    assert.equal(wrongMasterPin.status, 401);
    assert.equal(wrongMasterPin.body.error.code, "invalid_master_pin");

    await request(app)
      .post("/api/auth/login")
      .send({ username: "owner", password: "WrongPassword1" });

    const allAudit = await request(app).get("/api/audit?limit=50").set("Authorization", ownerAuth);
    const actions = allAudit.body.events.map((event: { action: string }) => event.action);
    for (const action of [
      "auth.quick_switch",
      "auth.quick_switch_failed",
      "auth.master_pin_set",
      "auth.master_pin_verified",
      "auth.master_pin_verification_failed",
      "auth.login_failed",
    ]) {
      assert.ok(actions.includes(action), action);
    }
    const failedLogin = allAudit.body.events.find(
      (event: { action: string }) => event.action === "auth.login_failed",
    );
    assert.equal(failedLogin.actor, null);
    assert.equal(failedLogin.metadata.username, "owner");

    const page = await request(app).get("/api/audit?limit=2").set("Authorization", ownerAuth);
    assert.equal(page.body.events.length, 2);
    const beforeId = allAudit.body.events[2].id;
    const older = await request(app)
      .get(`/api/audit?limit=10&beforeId=${beforeId}`)
      .set("Authorization", ownerAuth);
    assert.ok(older.body.events.length > 0);
    assert.ok(older.body.events.every((event: { id: number }) => event.id < beforeId));

    for (const query of ["limit=0", "limit=201", "limit=abc", "beforeId=0"]) {
      const invalid = await request(app).get(`/api/audit?${query}`).set("Authorization", ownerAuth);
      assert.equal(invalid.status, 400, query);
      assert.equal(invalid.body.error.code, "validation_error");
    }
  } finally {
    cleanup();
  }
});

test("user updates react immediately, revoke sessions when needed, and protect the last owner", async () => {
  const { app, cleanup } = createAuthApp();
  try {
    const ownerSession = await setupAndLogin(app);
    const ownerAuth = bearer(ownerSession.token);

    const created = await request(app).post("/api/users").set("Authorization", ownerAuth).send({
      username: "cashier1",
      displayName: "Cashier One",
      role: "cashier",
      password: "CashierPass1",
      pin: "5678",
    });
    assert.equal(created.status, 201);
    const cashierId = created.body.user.id;
    const cashierSession = await loginAs(app, "cashier1", "CashierPass1");
    const firstCashierAuth = bearer(cashierSession.token);

    const rename = await request(app)
      .patch(`/api/users/${cashierId}`)
      .set("Authorization", ownerAuth)
      .send({ displayName: "Senior Cashier" });
    assert.equal(rename.status, 200);
    assert.equal(rename.body.user.displayName, "Senior Cashier");
    const meAfterRename = await request(app)
      .get("/api/auth/me")
      .set("Authorization", firstCashierAuth);
    assert.equal(meAfterRename.body.user.displayName, "Senior Cashier");

    const invalidRole = await request(app)
      .patch(`/api/users/${cashierId}`)
      .set("Authorization", ownerAuth)
      .send({ role: "supervisor" });
    assert.equal(invalidRole.status, 400);
    assert.equal(invalidRole.body.error.code, "validation_error");

    const changePassword = await request(app)
      .patch(`/api/users/${cashierId}`)
      .set("Authorization", ownerAuth)
      .send({ password: "NewPassword123" });
    assert.equal(changePassword.status, 200);

    const oldSession = await request(app)
      .get("/api/auth/me")
      .set("Authorization", firstCashierAuth);
    assert.equal(oldSession.status, 401);
    assert.equal(oldSession.body.error.code, "invalid_session");
    assert.equal(
      (
        await request(app)
          .post("/api/auth/login")
          .send({ username: "cashier1", password: "CashierPass1" })
      ).status,
      401,
    );

    const newLogin = await loginAs(app, "cashier1", "NewPassword123");
    const activeCashierAuth = bearer(newLogin.token);
    const deactivate = await request(app)
      .patch(`/api/users/${cashierId}`)
      .set("Authorization", ownerAuth)
      .send({ active: false });
    assert.equal(deactivate.status, 200);
    assert.equal(deactivate.body.user.active, false);
    assert.equal(
      (await request(app).get("/api/auth/me").set("Authorization", activeCashierAuth)).status,
      401,
    );
    assert.equal(
      (
        await request(app)
          .post("/api/auth/login")
          .send({ username: "cashier1", password: "NewPassword123" })
      ).status,
      401,
    );

    const missingUser = await request(app)
      .patch("/api/users/does-not-exist")
      .set("Authorization", ownerAuth)
      .send({ displayName: "Nobody" });
    assert.equal(missingUser.status, 404);
    assert.equal(missingUser.body.error.code, "user_not_found");

    const demoteSelf = await request(app)
      .patch(`/api/users/${ownerSession.user.id}`)
      .set("Authorization", ownerAuth)
      .send({ role: "manager" });
    assert.equal(demoteSelf.status, 409);
    assert.equal(demoteSelf.body.error.code, "last_owner_protected");

    const secondOwner = await request(app).post("/api/users").set("Authorization", ownerAuth).send({
      username: "owner2",
      displayName: "Owner Two",
      role: "owner",
      password: "OwnerTwoPass1",
    });
    assert.equal(secondOwner.status, 201);
    const secondOwnerSession = await loginAs(app, "owner2", "OwnerTwoPass1");
    const deactivateSelf = await request(app)
      .patch(`/api/users/${secondOwner.body.user.id}`)
      .set("Authorization", bearer(secondOwnerSession.token))
      .send({ active: false });
    assert.equal(deactivateSelf.status, 409);
    assert.equal(deactivateSelf.body.error.code, "cannot_deactivate_self");
  } finally {
    cleanup();
  }
});
