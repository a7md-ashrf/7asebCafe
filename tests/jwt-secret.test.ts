import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { loadOrCreateJwtSecret } from "../main/security/jwt-secret";

function makeTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "sevenaseb-secret-"));
}

test("loadOrCreateJwtSecret prefers a valid JWT_SECRET environment value", () => {
  const tempDir = makeTempDir();
  try {
    const envSecret = "environment-secret-that-is-long-enough-123";
    assert.equal(loadOrCreateJwtSecret(tempDir, { JWT_SECRET: envSecret }), envSecret);
    assert.equal(fs.existsSync(path.join(tempDir, "jwt-secret")), false);

    assert.throws(
      () => loadOrCreateJwtSecret(tempDir, { JWT_SECRET: "too-short" }),
      /at least 32 characters/,
    );
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("loadOrCreateJwtSecret generates, persists, and reloads a secret file", () => {
  const tempDir = makeTempDir();
  try {
    const generated = loadOrCreateJwtSecret(tempDir, {});
    assert.ok(generated.length >= 64);
    assert.equal(loadOrCreateJwtSecret(tempDir, {}), generated);

    const secretPath = path.join(tempDir, "jwt-secret");
    assert.equal(fs.readFileSync(secretPath, "utf8").trim(), generated);
    if (process.platform !== "win32") {
      assert.equal(fs.statSync(secretPath).mode & 0o777, 0o600);
    }
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("loadOrCreateJwtSecret refuses a corrupted stored secret instead of rotating silently", () => {
  const tempDir = makeTempDir();
  try {
    fs.writeFileSync(path.join(tempDir, "jwt-secret"), "short");
    assert.throws(() => loadOrCreateJwtSecret(tempDir, {}), /Stored JWT secret/);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
