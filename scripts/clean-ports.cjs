#!/usr/bin/env node
"use strict";

const { spawnSync } = require("node:child_process");

const ports = process.argv
  .slice(2)
  .map((value) => Number(value))
  .filter((value) => Number.isInteger(value) && value > 0 && value <= 65535);

if (ports.length === 0) {
  console.error("Usage: node scripts/clean-ports.cjs <port> [port...]");
  process.exit(2);
}

function findWindowsPids(port) {
  const result = spawnSync("netstat", ["-ano", "-p", "tcp"], { encoding: "utf8" });
  if (result.status !== 0 || !result.stdout) return [];

  const pids = new Set();
  for (const line of result.stdout.split(/\r?\n/)) {
    if (!line.includes(`:${port}`) || !line.includes("LISTENING")) continue;
    const parts = line.trim().split(/\s+/);
    const pid = Number(parts.at(-1));
    if (Number.isInteger(pid) && pid > 0) pids.add(pid);
  }
  return [...pids];
}

function findUnixPids(port) {
  const result = spawnSync("lsof", ["-ti", `tcp:${port}`, "-sTCP:LISTEN"], {
    encoding: "utf8",
  });
  if (result.status !== 0 || !result.stdout) return [];

  return [
    ...new Set(
      result.stdout
        .split(/\s+/)
        .map((value) => Number(value))
        .filter((pid) => Number.isInteger(pid) && pid > 0),
    ),
  ];
}

for (const port of ports) {
  const pids = process.platform === "win32" ? findWindowsPids(port) : findUnixPids(port);
  for (const pid of pids) {
    try {
      process.kill(pid, "SIGTERM");
      console.log(`Stopped process ${pid} on port ${port}`);
    } catch (error) {
      const code = error && typeof error === "object" ? error.code : undefined;
      if (code !== "ESRCH") console.warn(`Could not stop process ${pid} on port ${port}`);
    }
  }
}
