#!/usr/bin/env node
"use strict";

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const rootDir = path.resolve(__dirname, "..");
const sqliteDir = path.join(rootDir, "node_modules", "better-sqlite3");
const rebuildCli = path.join(rootDir, "node_modules", "@electron", "rebuild", "lib", "cli.js");

if (!fs.existsSync(sqliteDir) || !fs.existsSync(rebuildCli)) {
  process.exit(0);
}

const electronVersion = require(
  path.join(rootDir, "node_modules", "electron", "package.json"),
).version;

const result = spawnSync(
  process.execPath,
  [rebuildCli, "-f", "-w", "better-sqlite3", "-v", electronVersion],
  { cwd: rootDir, stdio: "inherit" },
);

if (result.error) {
  console.error(result.error);
  process.exit(1);
}

process.exit(result.status ?? 1);
