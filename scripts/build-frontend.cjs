#!/usr/bin/env node
"use strict";

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const rootDir = path.resolve(__dirname, "..");
const frontendDir = path.join(rootDir, "frontend");
const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
const useShell = process.platform === "win32";

function runNpm(args) {
  const result = spawnSync(npmCmd, args, {
    cwd: frontendDir,
    stdio: "inherit",
    shell: useShell,
  });

  if (result.error) {
    console.error(result.error);
    process.exit(1);
  }

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

if (!fs.existsSync(path.join(frontendDir, "node_modules", ".bin", "next"))) {
  console.log("[build:frontend] Installing frontend dependencies...");
  runNpm(["ci"]);
}

runNpm(["run", "build"]);

const indexFile = path.join(frontendDir, "out", "index.html");
if (!fs.existsSync(indexFile)) {
  console.error(`[build:frontend] Expected static export at ${indexFile}`);
  process.exit(1);
}
