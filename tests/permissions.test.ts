import assert from "node:assert/strict";
import test from "node:test";
import { USER_ROLES } from "../shared/auth";
import { hasPermission, PERMISSIONS, permissionsForRole } from "../shared/permissions";

test("owner has every permission and all roles have at least one permission", () => {
  for (const permission of PERMISSIONS) {
    assert.equal(hasPermission("owner", permission), true, permission);
  }
  for (const role of USER_ROLES) {
    assert.ok(permissionsForRole(role).length > 0, role);
  }
});

test("manager has operational, staff-view, and audit access without owner-only controls", () => {
  for (const permission of [
    "pos.access",
    "orders.manage",
    "catalog.manage",
    "coupons.manage",
    "inventory.manage",
    "reports.view",
    "staff.view",
    "settings.view",
    "audit.view",
    "backup.manage",
  ] as const) {
    assert.equal(hasPermission("manager", permission), true, permission);
  }
  for (const permission of ["staff.manage", "settings.manage", "masterPin.manage"] as const) {
    assert.equal(hasPermission("manager", permission), false, permission);
  }
});

test("cashier, server, and chef permissions stay scoped to their duties", () => {
  assert.equal(hasPermission("cashier", "orders.manage"), true);
  assert.equal(hasPermission("cashier", "customers.manage"), true);
  assert.equal(hasPermission("cashier", "coupons.manage"), false);
  assert.equal(hasPermission("cashier", "settings.view"), false);
  assert.equal(hasPermission("cashier", "staff.view"), false);
  assert.equal(hasPermission("cashier", "audit.view"), false);

  assert.equal(hasPermission("server", "tables.manage"), true);
  assert.equal(hasPermission("server", "orders.manage"), true);
  assert.equal(hasPermission("server", "reports.view"), false);
  assert.equal(hasPermission("server", "catalog.manage"), false);

  assert.equal(hasPermission("chef", "kitchen.manage"), true);
  assert.equal(hasPermission("chef", "inventory.view"), true);
  assert.equal(hasPermission("chef", "pos.access"), false);
  assert.equal(hasPermission("chef", "settings.view"), false);
});
