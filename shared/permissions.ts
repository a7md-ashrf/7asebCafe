import type { UserRole } from "./auth";

export const PERMISSIONS = [
  "dashboard.view",
  "pos.access",
  "orders.view",
  "orders.manage",
  "tables.view",
  "tables.manage",
  "kitchen.view",
  "kitchen.manage",
  "catalog.view",
  "catalog.manage",
  "inventory.view",
  "inventory.manage",
  "customers.view",
  "customers.manage",
  "coupons.manage",
  "reports.view",
  "staff.view",
  "staff.manage",
  "settings.view",
  "settings.manage",
  "audit.view",
  "backup.manage",
  "masterPin.manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const ALL_PERMISSIONS = new Set<Permission>(PERMISSIONS);

const ROLE_PERMISSIONS: Record<UserRole, ReadonlySet<Permission>> = {
  owner: ALL_PERMISSIONS,
  manager: new Set<Permission>([
    "dashboard.view",
    "pos.access",
    "orders.view",
    "orders.manage",
    "tables.view",
    "tables.manage",
    "kitchen.view",
    "kitchen.manage",
    "catalog.view",
    "catalog.manage",
    "inventory.view",
    "inventory.manage",
    "customers.view",
    "customers.manage",
    "coupons.manage",
    "reports.view",
    "staff.view",
    "settings.view",
    "audit.view",
    "backup.manage",
  ]),
  cashier: new Set<Permission>([
    "dashboard.view",
    "pos.access",
    "orders.view",
    "orders.manage",
    "tables.view",
    "catalog.view",
    "customers.view",
    "customers.manage",
  ]),
  server: new Set<Permission>([
    "pos.access",
    "orders.view",
    "orders.manage",
    "tables.view",
    "tables.manage",
    "catalog.view",
    "customers.view",
  ]),
  chef: new Set<Permission>([
    "kitchen.view",
    "kitchen.manage",
    "orders.view",
    "catalog.view",
    "inventory.view",
  ]),
};

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].has(permission);
}

export function permissionsForRole(role: UserRole): Permission[] {
  return [...ROLE_PERMISSIONS[role]];
}
