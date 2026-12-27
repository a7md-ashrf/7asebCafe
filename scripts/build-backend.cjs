#!/usr/bin/env node
"use strict";

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const rootDir = path.resolve(__dirname, "..");
const distDir = path.join(rootDir, "dist");
const tscBin = path.join(rootDir, "node_modules", "typescript", "bin", "tsc");

fs.rmSync(distDir, { recursive: true, force: true });

const result = spawnSync(process.execPath, [tscBin, "-p", "tsconfig.build.json"], {
  cwd: rootDir,
  stdio: "inherit",
});

if (result.error) {
  console.error(result.error);
  process.exit(1);
}

process.exit(result.status ?? 1);
