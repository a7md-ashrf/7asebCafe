import assert from "node:assert/strict";
import test from "node:test";
import { DESIGN_NAV_ITEM, NAV_GROUPS, findNavItem } from "../frontend/src/lib/navigation";
import { DEFAULT_PREFERENCES, parsePreferences } from "../frontend/src/lib/preferences-shared";
import { isPathActive, normalizePathname } from "../frontend/src/lib/utils";

test("normalizePathname removes trailing slashes and keeps the root path", () => {
  assert.equal(normalizePathname("/"), "/");
  assert.equal(normalizePathname(""), "/");
  assert.equal(normalizePathname("/pos/"), "/pos");
  assert.equal(normalizePathname("/pos///"), "/pos");
  assert.equal(normalizePathname("pos"), "/pos");
});

test("isPathActive matches exact sections and nested paths without prefix collisions", () => {
  assert.equal(isPathActive("/", "/"), true);
  assert.equal(isPathActive("/pos/", "/"), false);
  assert.equal(isPathActive("/pos/", "/pos"), true);
  assert.equal(isPathActive("/pos/cart/", "/pos"), true);
  assert.equal(isPathActive("/products", "/pos"), false);
  assert.equal(isPathActive("/settings", "/settings"), true);
});

test("parsePreferences falls back safely for missing, invalid, and partial storage", () => {
  assert.deepEqual(parsePreferences(null), DEFAULT_PREFERENCES);
  assert.deepEqual(parsePreferences("not json"), DEFAULT_PREFERENCES);
  assert.deepEqual(parsePreferences('"dark"'), DEFAULT_PREFERENCES);
  assert.deepEqual(parsePreferences('{"theme":"dark"}'), { theme: "dark", locale: "ar" });
  assert.deepEqual(parsePreferences('{"locale":"en"}'), { theme: "light", locale: "en" });
  assert.deepEqual(parsePreferences('{"theme":"neon","locale":"fr"}'), DEFAULT_PREFERENCES);
});

test("navigation exposes unique hrefs and resolves implemented routes", () => {
  const navItems = NAV_GROUPS.flatMap((group) => group.items);
  const hrefs = navItems.map((item) => item.href);
  assert.equal(new Set(hrefs).size, hrefs.length);
  assert.equal(hrefs.includes("/design"), false);
  assert.ok(hrefs.includes("/inventory"));
  assert.equal(findNavItem("/design/"), DESIGN_NAV_ITEM);
  assert.equal(findNavItem("/pos/")?.href, "/pos");
  assert.equal(findNavItem("/inventory/")?.href, "/inventory");
  assert.equal(findNavItem("/audit/")?.href, "/audit");
  assert.equal(findNavItem("/does-not-exist"), undefined);
});
