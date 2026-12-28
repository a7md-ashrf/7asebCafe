#!/usr/bin/env node
"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const PLATFORM_EXTENSIONS = {
  "linux-x64": ["AppImage", "deb"],
  "mac-arm64": ["dmg", "zip"],
  "mac-x64": ["dmg", "zip"],
  "win-x64": ["exe"],
};

function expectedArtifactNames(version, platform) {
  const extensions = PLATFORM_EXTENSIONS[platform];
  if (!extensions) throw new Error(`Unknown release platform: ${platform}`);
  const osName = platform.startsWith("linux")
    ? "linux"
    : platform.startsWith("mac")
      ? "mac"
      : "win";
  const arch = platform.endsWith("arm64") ? "arm64" : "x64";
  return extensions.map((ext) => `7aseb-${version}-${osName}-${arch}.${ext}`);
}

function platformChecksumName(platform) {
  return `SHA256SUMS-${platform}.txt`;
}

function sha256File(filePath) {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

function parseChecksumFile(filePath) {
  const entries = new Map();
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    if (line.trim() === "") continue;
    const match = /^([0-9a-f]{64})  (.+)$/.exec(line);
    if (!match) throw new Error(`Malformed checksum line in ${path.basename(filePath)}`);
    const [, hash, name] = match;
    if (entries.has(name)) throw new Error(`Duplicate checksum entry for ${name}`);
    entries.set(name, hash);
  }
  return entries;
}

function createChecksums({ dir, platform, version, out }) {
  const names = expectedArtifactNames(version, platform);
  const displayDir = dir.replace(/\\/g, "/").replace(/\/+$/, "");
  const lines = [];
  const files = [];
  for (const name of names) {
    const filePath = path.join(dir, name);
    if (!fs.existsSync(filePath)) {
      throw new Error(`Missing expected artifact: ${name}`);
    }
    lines.push(`${sha256File(filePath)}  ${name}`);
    files.push(`${displayDir}/${name}`);
  }
  const outPath = out ?? path.join(dir, platformChecksumName(platform));
  fs.writeFileSync(outPath, `${lines.join("\n")}\n`, "utf8");
  return { outPath, files, names };
}

function verifyChecksums({ dir, version }) {
  const expectedAll = new Set();
  const mergedEntries = [];
  for (const platform of Object.keys(PLATFORM_EXTENSIONS)) {
    const checksumPath = path.join(dir, platformChecksumName(platform));
    if (!fs.existsSync(checksumPath)) {
      throw new Error(`Missing platform checksum file: ${platformChecksumName(platform)}`);
    }
    const expected = expectedArtifactNames(version, platform);
    const entries = parseChecksumFile(checksumPath);
    if (entries.size !== expected.length) {
      throw new Error(`Unexpected checksum entry count for ${platform}`);
    }
    for (const name of expected) {
      expectedAll.add(name);
      const expectedHash = entries.get(name);
      if (!expectedHash) throw new Error(`Missing checksum for ${name}`);
      const filePath = path.join(dir, name);
      if (!fs.existsSync(filePath)) throw new Error(`Missing release artifact: ${name}`);
      const actualHash = sha256File(filePath);
      if (actualHash !== expectedHash) throw new Error(`Checksum mismatch for ${name}`);
      mergedEntries.push({ name, hash: expectedHash });
    }
    for (const name of entries.keys()) {
      if (!expected.includes(name)) throw new Error(`Unexpected checksum entry for ${name}`);
    }
  }

  for (const entry of fs.readdirSync(dir)) {
    if (entry === "SHA256SUMS.txt" || /^SHA256SUMS-.+\.txt$/.test(entry)) continue;
    if (!expectedAll.has(entry)) throw new Error(`Unexpected release asset: ${entry}`);
  }

  mergedEntries.sort((left, right) => left.name.localeCompare(right.name));
  const checksumFile = path.join(dir, "SHA256SUMS.txt");
  fs.writeFileSync(
    checksumFile,
    `${mergedEntries.map((entry) => `${entry.hash}  ${entry.name}`).join("\n")}\n`,
    "utf8",
  );
  return { checksumFile, artifacts: mergedEntries.map((entry) => entry.name) };
}

function parseOptions(options) {
  const parsed = {};
  for (let index = 0; index < options.length; index += 2) {
    const key = options[index];
    const value = options[index + 1];
    if (!key || !key.startsWith("--") || value === undefined) {
      throw new Error(`Expected --option value pairs, got: ${options.join(" ")}`);
    }
    parsed[key.slice(2)] = value;
  }
  return parsed;
}

function requireOptions(options, names) {
  for (const name of names) {
    if (!options[name]) throw new Error(`Missing --${name}`);
  }
}

async function main(args) {
  const [command, ...rest] = args;
  const options = parseOptions(rest);
  if (command === "create") {
    requireOptions(options, ["dir", "platform", "version"]);
    const result = createChecksums({
      dir: options.dir,
      platform: options.platform,
      version: options.version,
      ...(options.out ? { out: options.out } : {}),
    });
    for (const file of result.files) console.log(file);
    return;
  }
  if (command === "verify") {
    requireOptions(options, ["dir", "version"]);
    const result = verifyChecksums({ dir: options.dir, version: options.version });
    console.log(`Verified ${result.artifacts.length} release artifacts`);
    return;
  }
  throw new Error(
    "Usage: release-assets.cjs <create|verify> --dir <dir> --version <version> [--platform <platform>]",
  );
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`[release-assets] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
}

module.exports = {
  PLATFORM_EXTENSIONS,
  createChecksums,
  expectedArtifactNames,
  platformChecksumName,
  verifyChecksums,
};
