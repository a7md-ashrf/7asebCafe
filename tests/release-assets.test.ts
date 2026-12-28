import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const scriptPath = path.resolve("scripts/release-assets.cjs");

function runScript(args: string[]) {
  return spawnSync(process.execPath, [scriptPath, ...args], {
    encoding: "utf8",
    env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
  });
}

function createFakeArtifacts(version: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sevenaseb-release-assets-"));
  const platforms: Record<string, string[]> = {
    "linux-x64": ["AppImage", "deb"],
    "mac-arm64": ["dmg", "zip"],
    "mac-x64": ["dmg", "zip"],
    "win-x64": ["exe"],
  };
  for (const [platform, extensions] of Object.entries(platforms)) {
    const osName = platform.startsWith("linux")
      ? "linux"
      : platform.startsWith("mac")
        ? "mac"
        : "win";
    const arch = platform.endsWith("arm64") ? "arm64" : "x64";
    for (const extension of extensions) {
      fs.writeFileSync(
        path.join(dir, `7aseb-${version}-${osName}-${arch}.${extension}`),
        `${platform}:${extension}`,
      );
    }
    const created = runScript([
      "create",
      "--dir",
      dir,
      "--platform",
      platform,
      "--version",
      version,
    ]);
    assert.equal(created.status, 0, created.stderr);
  }
  return dir;
}

test("release asset checksums create per-platform files and verify all platforms", () => {
  const version = "1.2.3";
  const dir = createFakeArtifacts(version);
  try {
    const linuxChecksum = fs.readFileSync(path.join(dir, "SHA256SUMS-linux-x64.txt"), "utf8");
    assert.match(linuxChecksum, /^[0-9a-f]{64} {2}7aseb-1\.2\.3-linux-x64\.AppImage\n/);
    assert.match(linuxChecksum, /7aseb-1\.2\.3-linux-x64\.deb\n$/);

    const verified = runScript(["verify", "--dir", dir, "--version", version]);
    assert.equal(verified.status, 0, verified.stderr);
    assert.match(verified.stdout, /Verified 7 release artifacts/);
    const merged = fs.readFileSync(path.join(dir, "SHA256SUMS.txt"), "utf8");
    assert.equal(merged.trim().split("\n").length, 7);
    assert.match(merged, /7aseb-1\.2\.3-mac-arm64\.dmg/);
    assert.match(merged, /7aseb-1\.2\.3-win-x64\.exe/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("release asset verification rejects missing, mismatched, and unexpected artifacts", () => {
  const version = "1.2.3";
  const missingDir = createFakeArtifacts(version);
  try {
    fs.rmSync(path.join(missingDir, "7aseb-1.2.3-win-x64.exe"));
    const missing = runScript(["verify", "--dir", missingDir, "--version", version]);
    assert.notEqual(missing.status, 0);
    assert.match(missing.stderr, /Missing release artifact/);
  } finally {
    fs.rmSync(missingDir, { recursive: true, force: true });
  }

  const corruptDir = createFakeArtifacts(version);
  try {
    fs.writeFileSync(path.join(corruptDir, "7aseb-1.2.3-linux-x64.deb"), "tampered");
    const corrupt = runScript(["verify", "--dir", corruptDir, "--version", version]);
    assert.notEqual(corrupt.status, 0);
    assert.match(corrupt.stderr, /Checksum mismatch/);
  } finally {
    fs.rmSync(corruptDir, { recursive: true, force: true });
  }

  const extraDir = createFakeArtifacts(version);
  try {
    fs.writeFileSync(path.join(extraDir, "unexpected.txt"), "nope");
    const extra = runScript(["verify", "--dir", extraDir, "--version", version]);
    assert.notEqual(extra.status, 0);
    assert.match(extra.stderr, /Unexpected release asset/);
  } finally {
    fs.rmSync(extraDir, { recursive: true, force: true });
  }
});
