#!/usr/bin/env node
"use strict";

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const rootDir = path.resolve(__dirname, "..");
const electronPath = require("electron");
const requested = process.argv.slice(2);

const testFiles =
  requested.length > 0
    ? requested
    : fs
        .readdirSync(path.join(rootDir, "tests"))
        .filter((file) => file.endsWith(".test.ts"))
        .toSorted()
        .map((file) => path.join("tests", file));

const result = spawnSync(electronPath, ["--import", "tsx", "--test", ...testFiles], {
  cwd: rootDir,
  env: {
    ...process.env,
    ELECTRON_RUN_AS_NODE: "1",
  },
  stdio: "inherit",
});

if (result.error) {
  console.error(result.error);
  process.exit(1);
}

process.exit(result.status ?? 1);
