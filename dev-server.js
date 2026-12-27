#!/usr/bin/env node
"use strict";

const path = require("node:path");
const { version } = require("./package.json");
const { openApplicationDatabase, resolveDataDirOverride } = require("./dist/main/db");
const { loadEnvFile } = require("./dist/main/env");
const { createLogger } = require("./dist/main/logging/logger");
const { loadOrCreateJwtSecret } = require("./dist/main/security/jwt-secret");
const { startPosServer } = require("./dist/main/server");
const { startKdsServer } = require("./dist/main/kds-server");
const { startServerApp } = require("./dist/main/server-app");

const staticDir = path.join(__dirname, "frontend", "out");
const logger = createLogger("dev-server");
const servers = [];
let database = null;

loadEnvFile(path.join(__dirname, ".env"));

async function closeResources() {
  await Promise.allSettled(servers.map((server) => server.close()));
  servers.length = 0;

  if (database) {
    try {
      database.close();
    } catch {
      // Process is already shutting down.
    }
    database = null;
  }
}

async function main() {
  const dataDir = resolveDataDirOverride() ?? path.join(__dirname, ".data");
  const jwtSecret = loadOrCreateJwtSecret(dataDir);
  database = await openApplicationDatabase({ dataDir, logger });

  servers.push(
    await startPosServer({
      staticDir,
      version,
      database: database.db,
      mediaDir: database.paths.mediaDir,
      jwtSecret,
    }),
  );
  servers.push(
    await startKdsServer({
      staticDir,
      version,
      database: database.db,
      jwtSecret,
    }),
  );
  servers.push(
    await startServerApp({
      staticDir,
      version,
      mediaDir: database.paths.mediaDir,
      database: database.db,
      jwtSecret,
    }),
  );

  console.log(`7aseb POS         ${servers[0].url}`);
  console.log(`7aseb KDS         ${servers[1].url}`);
  console.log(`7aseb Server App  ${servers[2].url}`);
  console.log(`Database          ${database.paths.databasePath}`);
}

async function shutdown() {
  await closeResources();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : error);
  await closeResources();
  process.exit(1);
});
