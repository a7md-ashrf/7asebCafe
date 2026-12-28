import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_PORTS, resolvePort } from "../shared/ports";

test("default service ports are 3001, 3002, and 3003", () => {
  assert.deepEqual(DEFAULT_PORTS, { pos: 3001, kds: 3002, serverApp: 3003 });
});

test("resolvePort uses fallback for missing or blank values", () => {
  assert.equal(resolvePort(undefined, 3001), 3001);
  assert.equal(resolvePort("", 3001), 3001);
  assert.equal(resolvePort("   ", 3001), 3001);
});

test("resolvePort accepts a valid port override", () => {
  assert.equal(resolvePort("4100", 3001), 4100);
  assert.equal(resolvePort("0", 3001), 0);
});

test("resolvePort rejects invalid values", () => {
  for (const value of ["abc", "-1", "65536", "3001.5", "NaN"]) {
    assert.throws(() => resolvePort(value, 3001), /Invalid port value/);
  }
});
