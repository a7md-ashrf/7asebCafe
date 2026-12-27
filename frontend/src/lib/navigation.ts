import type { Permission } from "./auth-types";
import type { AppIconName } from "./icon-names";
import { normalizePathname } from "./utils";

export interface NavItem {
  href: string;
  labelKey: string;
  icon: AppIconName;
  permission?: Permission;
}

export interface NavGroup {
  labelKey: string;
  items: readonly NavItem[];
}

export const NAV_GROUPS: readonly NavGroup[] = [
  {
    labelKey: "navGroups.operations",
    items: [
      { href: "/", labelKey: "nav.overview", icon: "layout-dashboard" },
      {
        href: "/pos",
        labelKey: "nav.pos",
        icon: "shopping-cart",
        permission: "pos.access",
      },
      {
        href: "/orders",
        labelKey: "nav.orders",
        icon: "clipboard-list",
        permission: "orders.view",
      },
      {
        href: "/tables",
        labelKey: "nav.tables",
        icon: "boxes",
        permission: "tables.view",
      },
    ],
  },
  {
    labelKey: "navGroups.catalog",
    items: [
      {
        href: "/products",
        labelKey: "nav.products",
        icon: "tags",
        permission: "catalog.view",
      },
      {
        href: "/inventory",
        labelKey: "nav.inventory",
        icon: "package",
        permission: "inventory.view",
      },
    ],
  },
  {
    labelKey: "navGroups.insights",
    items: [
      {
        href: "/customers",
        labelKey: "nav.customers",
        icon: "users",
        permission: "customers.view",
      },
      {
        href: "/reports",
        labelKey: "nav.reports",
        icon: "bar-chart-3",
        permission: "reports.view",
      },
    ],
  },
  {
    labelKey: "navGroups.system",
    items: [
      {
        href: "/staff",
        labelKey: "nav.staff",
        icon: "user-cog",
        permission: "staff.view",
      },
      {
        href: "/settings",
        labelKey: "nav.settings",
        icon: "settings",
        permission: "settings.view",
      },
      {
        href: "/audit",
        labelKey: "nav.audit",
        icon: "activity",
        permission: "audit.view",
      },
    ],
  },
];

export const DESIGN_NAV_ITEM: NavItem = {
  href: "/design",
  labelKey: "nav.design",
  icon: "pencil",
};

const PRIMARY_NAV_ITEMS = NAV_GROUPS.flatMap((group) => group.items);
const ALL_NAV_ITEMS = [...PRIMARY_NAV_ITEMS, DESIGN_NAV_ITEM];
const IMPLEMENTED_SLUGS = new Set([
  "pos",
  "orders",
  "tables",
  "products",
  "staff",
  "settings",
  "audit",
]);

export const PLACEHOLDER_SLUGS: readonly string[] = PRIMARY_NAV_ITEMS.filter(
  (item) => item.href !== "/" && !IMPLEMENTED_SLUGS.has(item.href.slice(1)),
).map((item) => item.href.slice(1));

export function findNavItem(pathname: string): NavItem | undefined {
  const target = normalizePathname(pathname);
  return ALL_NAV_ITEMS.find((item) => normalizePathname(item.href) === target);
}
