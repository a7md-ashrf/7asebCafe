import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import express from "express";
import request from "supertest";
import { DEFAULT_APP_SETTINGS } from "../shared/settings";
import { createApiClient } from "../frontend/src/lib/api-client";
import { createSettingsApi } from "../frontend/src/lib/settings-api";
import { createErrorHandler } from "../main/http/errors";
import {
  getOperationId,
  operationContext,
  resolveOperationId,
} from "../main/http/operation-context";
import { createApiRateLimiter } from "../main/http/rate-limit";
import { createLogger } from "../main/logging/logger";
import { createPosApp, startPosServer } from "../main/server";
import { DEFAULT_SETUP_PAYLOAD, setupAndLogin, TEST_JWT_SECRET } from "./helpers/auth-fixtures";
import { createStaticFixture, createTestDatabase } from "./helpers/fixtures";

const silentLogger = createLogger("test", () => {});

test("authenticated GET and PATCH /api/settings validate, normalize, persist, and echo operation ids", async () => {
  const staticDir = createStaticFixture();
  const database = createTestDatabase();
  try {
    const app = createPosApp({
      staticDir,
      mediaDir: path.join(staticDir, "media"),
      database,
      jwtSecret: TEST_JWT_SECRET,
      version: "1.0.0",
    });

    const unauthenticated = await request(app).get("/api/settings");
    assert.equal(unauthenticated.status, 401);
    assert.equal(unauthenticated.body.error.code, "unauthenticated");

    const session = await setupAndLogin(app);
    const authorization = `Bearer ${session.token}`;
    const setupSettings = {
      ...DEFAULT_APP_SETTINGS,
      storeName: DEFAULT_SETUP_PAYLOAD.storeName,
      setupCompleted: true,
    };

    const initial = await request(app)
      .get("/api/settings")
      .set("Authorization", authorization)
      .set("X-Operation-Id", "settings-op-1");
    assert.equal(initial.status, 200);
    assert.equal(initial.headers["x-operation-id"], "settings-op-1");
    assert.deepEqual(initial.body, { settings: setupSettings });

    const updated = await request(app)
      .patch("/api/settings")
      .set("Authorization", authorization)
      .send({
        storeName: "  Café 7aseb  ",
        locale: "en",
        currency: "usd",
      });
    assert.equal(updated.status, 200);
    assert.match(String(updated.headers["x-operation-id"]), /^[0-9a-f-]{36}$/);
    assert.deepEqual(updated.body, {
      settings: {
        ...setupSettings,
        storeName: "Café 7aseb",
        locale: "en",
        currency: "USD",
      },
    });

    const read = await request(app).get("/api/settings").set("Authorization", authorization);
    assert.deepEqual(read.body, updated.body);

    const invalid = await request(app)
      .patch("/api/settings")
      .set("Authorization", authorization)
      .set("X-Operation-Id", "invalid operation id!")
      .send({ locale: "fr", unknown: true });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.body.error.code, "validation_error");
    assert.equal(invalid.body.error.message, "Validation failed");
    assert.equal(typeof invalid.body.error.operationId, "string");
    assert.notEqual(invalid.body.error.operationId, "invalid operation id!");
    assert.equal(invalid.headers["x-operation-id"], invalid.body.error.operationId);
    assert.deepEqual(
      invalid.body.error.issues.map((issue: { field: string }) => issue.field),
      ["locale", "unknown"],
    );

    const invalidJson = await request(app)
      .patch("/api/settings")
      .set("Authorization", authorization)
      .set("Content-Type", "application/json")
      .send('{"locale":');
    assert.equal(invalidJson.status, 400);
    assert.equal(invalidJson.body.error.code, "invalid_json");
    assert.equal(typeof invalidJson.body.error.operationId, "string");

    const after = await request(app).get("/api/settings").set("Authorization", authorization);
    assert.deepEqual(after.body, updated.body);
  } finally {
    database.close();
    fs.rmSync(staticDir, { recursive: true, force: true });
  }
});

test("resolveOperationId accepts safe values and replaces invalid or oversized values", () => {
  assert.equal(resolveOperationId("client-op:123"), "client-op:123");
  assert.equal(resolveOperationId(["array-op"]), "array-op");

  const invalid = resolveOperationId("not valid!");
  assert.notEqual(invalid, "not valid!");
  assert.match(invalid, /^[0-9a-f-]{36}$/);

  const oversized = resolveOperationId("a".repeat(65));
  assert.notEqual(oversized, "a".repeat(65));
  assert.match(oversized, /^[0-9a-f-]{36}$/);
});

test("API rate limiter returns a 429 error envelope with the operation id", async () => {
  const app = express();
  app.use(operationContext);
  app.use("/api", createApiRateLimiter({ windowMs: 60_000, limit: 2 }));
  app.get("/api/ping", (_request, response) => {
    response.json({ ok: true, operationId: getOperationId(response) });
  });
  app.use(createErrorHandler(silentLogger));

  const agent = request(app);
  assert.equal((await agent.get("/api/ping")).status, 200);
  assert.equal((await agent.get("/api/ping")).status, 200);

  const blocked = await agent.get("/api/ping").set("X-Operation-Id", "limit-op");
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers["x-operation-id"], "limit-op");
  assert.deepEqual(blocked.body, {
    error: {
      code: "rate_limited",
      message: "Too many requests. Please try again later.",
      operationId: "limit-op",
    },
  });
});

test("frontend settings API client round-trips against the real POS server", async () => {
  const staticDir = createStaticFixture();
  const database = createTestDatabase();
  const server = await startPosServer({
    staticDir,
    mediaDir: path.join(staticDir, "media"),
    port: 0,
    database,
    version: "1.2.3",
    jwtSecret: TEST_JWT_SECRET,
  });
  try {
    const setupResponse = await fetch(`${server.url}/api/auth/setup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(DEFAULT_SETUP_PAYLOAD),
    });
    assert.equal(setupResponse.status, 201);

    const loginResponse = await fetch(`${server.url}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: DEFAULT_SETUP_PAYLOAD.username,
        password: DEFAULT_SETUP_PAYLOAD.password,
      }),
    });
    assert.equal(loginResponse.status, 200);
    const session = (await loginResponse.json()) as { token: string };

    const client = createApiClient({
      origin: server.url,
      fetchImpl: globalThis.fetch,
      getAuthToken: () => session.token,
    });
    const settingsApi = createSettingsApi(client);

    const loaded = await settingsApi.get();
    assert.equal(loaded.storeName, DEFAULT_SETUP_PAYLOAD.storeName);
    assert.equal(loaded.setupCompleted, true);

    const updated = await settingsApi.update({ locale: "en", currency: "usd", taxRate: 14 });
    assert.equal(updated.locale, "en");
    assert.equal(updated.currency, "USD");
    assert.equal(updated.taxRate, 14);
    assert.equal((await settingsApi.get()).currency, "USD");

    const anonymousClient = createApiClient({
      origin: server.url,
      fetchImpl: globalThis.fetch,
      getAuthToken: () => null,
    });
    await assert.rejects(createSettingsApi(anonymousClient).get(), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.equal((error as { code?: string }).code, "unauthenticated");
      assert.equal((error as { status?: number }).status, 401);
      return true;
    });

    await assert.rejects(settingsApi.update({ locale: "fr" as "ar" }), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.equal(error.name, "ApiError");
      assert.equal((error as { code?: string }).code, "validation_error");
      assert.equal((error as { status?: number }).status, 400);
      assert.equal((error as { issues?: unknown[] }).issues?.length, 1);
      assert.equal(typeof (error as { operationId?: string }).operationId, "string");
      return true;
    });
  } finally {
    await server.close();
    database.close();
    fs.rmSync(staticDir, { recursive: true, force: true });
  }
});
