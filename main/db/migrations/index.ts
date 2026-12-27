import type { Migration } from "../migration-runner";
import { migration0001Foundation } from "./0001-foundation";
import { migration0002AuthAudit } from "./0002-auth-audit";
import { migration0003Catalog } from "./0003-catalog";
import { migration0004Orders } from "./0004-orders";
import { migration0005Payments } from "./0005-payments";
import { migration0006TablesKitchen } from "./0006-tables-kitchen";

export const MIGRATIONS: readonly Migration[] = [
  migration0001Foundation,
  migration0002AuthAudit,
  migration0003Catalog,
  migration0004Orders,
  migration0005Payments,
  migration0006TablesKitchen,
];
