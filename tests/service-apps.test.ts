import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import request from "supertest";
import { createKdsApp } from "../main/kds-server";
import { createPosApp, startPosServer } from "../main/server";
import { createServerApp } from "../main/server-app";
import { TEST_JWT_SECRET } from "./helpers/auth-fixtures";
import { createStaticFixture, createTestDatabase } from "./helpers/fixtures";

test("POS health endpoint reports service metadata and security headers", async () => {
  const staticDir = createStaticFixture();
  const database = createTestDatabase();
  try {
    const response = await request(
      createPosApp({
        staticDir,
        version: "1.2.3",
        database,
        mediaDir: path.join(staticDir, "media"),
        jwtSecret: TEST_JWT_SECRET,
      }),
    ).get("/api/health");

    assert.equal(response.status, 200);
    assert.deepEqual(response.body, {
      status: "ok",
      service: "pos",
      name: "7aseb POS",
      version: "1.2.3",
    });
    assert.match(String(response.headers["content-security-policy"]), /default-src 'self'/);
    assert.equal(response.headers["x-content-type-options"], "nosniff");
    assert.equal(response.headers["x-frame-options"], "DENY");
    assert.equal(typeof response.headers["x-operation-id"], "string");
  } finally {
    database.close();
    fs.rmSync(staticDir, { recursive: true, force: true });
  }
});

test("KDS and Server App roots redirect to their own pages", async () => {
  const staticDir = createStaticFixture();
  const database = createTestDatabase();
  try {
    const kdsApp = createKdsApp({ staticDir, database, jwtSecret: TEST_JWT_SECRET });
    const kdsHealth = await request(kdsApp).get("/api/health");
    assert.equal(kdsHealth.status, 200);
    assert.equal(kdsHealth.body.service, "kds");

    const kdsRoot = await request(kdsApp).get("/");
    assert.equal(kdsRoot.status, 302);
    assert.equal(kdsRoot.headers.location, "/kds/");

    const kdsPage = await request(kdsApp).get("/kds/");
    assert.equal(kdsPage.status, 200);
    assert.match(kdsPage.text, /KDS_MARKER/);

    const kdsTickets = await request(kdsApp).get("/api/kitchen/tickets");
    assert.equal(kdsTickets.status, 401);

    const serverApp = createServerApp({
      staticDir,
      mediaDir: path.join(staticDir, "media"),
      database,
      jwtSecret: TEST_JWT_SECRET,
    });
    const serverRoot = await request(serverApp).get("/");
    assert.equal(serverRoot.status, 302);
    assert.equal(serverRoot.headers.location, "/server/");

    const serverPage = await request(serverApp).get("/server/");
    assert.equal(serverPage.status, 200);
    assert.match(serverPage.text, /SERVER_MARKER/);

    const serverTables = await request(serverApp).get("/api/tables/tables");
    assert.equal(serverTables.status, 401);
  } finally {
    database.close();
    fs.rmSync(staticDir, { recursive: true, force: true });
  }
});

test("unknown API routes return JSON 404 with an operation id and SPA routes return index.html", async () => {
  const staticDir = createStaticFixture();
  const database = createTestDatabase();
  try {
    const app = createPosApp({
      staticDir,
      database,
      mediaDir: path.join(staticDir, "media"),
      jwtSecret: TEST_JWT_SECRET,
    });
    const apiResponse = await request(app).get("/api/unknown").set("X-Operation-Id", "client-op-1");

    assert.equal(apiResponse.status, 404);
    assert.equal(apiResponse.headers["x-operation-id"], "client-op-1");
    assert.deepEqual(apiResponse.body, {
      error: {
        code: "not_found",
        message: "API endpoint not found",
        operationId: "client-op-1",
      },
    });

    const spaResponse = await request(app).get("/pos/cart").set("Accept", "text/html");
    assert.equal(spaResponse.status, 200);
    assert.match(spaResponse.text, /POS_MARKER/);

    const missingAsset = await request(app).get("/missing.js").set("Accept", "text/html");
    assert.equal(missingAsset.status, 404);
  } finally {
    database.close();
    fs.rmSync(staticDir, { recursive: true, force: true });
  }
});

test("startPosServer serves the static app on an ephemeral port and closes cleanly", async () => {
  const staticDir = createStaticFixture();
  const database = createTestDatabase();
  const server = await startPosServer({
    staticDir,
    mediaDir: path.join(staticDir, "media"),
    port: 0,
    version: "9.9.9",
    database,
    jwtSecret: TEST_JWT_SECRET,
  });
  try {
    assert.match(server.url, /^http:\/\/127\.0\.0\.1:\d+$/);
    const response = await fetch(`${server.url}/api/health`);
    assert.equal(response.status, 200);
    const body = (await response.json()) as { version: string; service: string };
    assert.equal(body.service, "pos");
    assert.equal(body.version, "9.9.9");
  } finally {
    await server.close();
    database.close();
    fs.rmSync(staticDir, { recursive: true, force: true });
  }
});

test("startPosServer refuses to start without a frontend build", async () => {
  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), "sevenaseb-empty-"));
  const database = createTestDatabase();
  try {
    await assert.rejects(
      startPosServer({
        staticDir: emptyDir,
        mediaDir: path.join(emptyDir, "media"),
        port: 0,
        database,
        jwtSecret: TEST_JWT_SECRET,
      }),
      /Frontend static export is missing/,
    );
  } finally {
    database.close();
    fs.rmSync(emptyDir, { recursive: true, force: true });
  }
});
