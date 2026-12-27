import { randomUUID } from "node:crypto";
import {
  parseCreateAddon,
  parseCreateAddonGroup,
  parseUpdateAddon,
  parseUpdateAddonGroup,
  validateGroupSelections,
  type Addon,
  type AddonGroup,
} from "../../../shared/catalog";
import { ValidationError } from "../../../shared/errors";
import type { SqliteDatabase } from "../../db/connection";
import { recordAuditEvent } from "../audit-log";
import { ServiceError } from "../service-error";
import type { CatalogMutationContext } from "./context";

interface AddonGroupRow {
  id: string;
  name: string;
  description: string;
  required: number;
  min_selections: number;
  max_selections: number | null;
  sort_order: number;
  active: number;
  created_at: string;
  updated_at: string;
}

interface AddonRow {
  id: string;
  group_id: string;
  name: string;
  price_minor: number;
  sort_order: number;
  active: number;
  created_at: string;
  updated_at: string;
}

function mapAddon(row: AddonRow): Addon {
  return {
    id: row.id,
    groupId: row.group_id,
    name: row.name,
    priceMinor: row.price_minor,
    sortOrder: row.sort_order,
    active: row.active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapGroup(row: AddonGroupRow, addons: Addon[]): AddonGroup {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    required: row.required === 1,
    minSelections: row.min_selections,
    maxSelections: row.max_selections,
    sortOrder: row.sort_order,
    active: row.active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    addons,
  };
}

function isUniqueConstraint(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: string }).code === "SQLITE_CONSTRAINT_UNIQUE"
  );
}

function getAddonGroupRow(database: SqliteDatabase, id: string): AddonGroupRow | undefined {
  return database.prepare("SELECT * FROM addon_groups WHERE id = ?").get(id) as
    | AddonGroupRow
    | undefined;
}

function listAddonRows(database: SqliteDatabase, groupId?: string): AddonRow[] {
  if (groupId !== undefined) {
    return database
      .prepare(
        "SELECT * FROM addons WHERE group_id = ? ORDER BY sort_order ASC, name COLLATE NOCASE ASC",
      )
      .all(groupId) as AddonRow[];
  }
  return database
    .prepare("SELECT * FROM addons ORDER BY group_id ASC, sort_order ASC, name COLLATE NOCASE ASC")
    .all() as AddonRow[];
}

export function listAddonGroups(database: SqliteDatabase): AddonGroup[] {
  const groups = database
    .prepare("SELECT * FROM addon_groups ORDER BY sort_order ASC, name COLLATE NOCASE ASC")
    .all() as AddonGroupRow[];
  const addonsByGroup = new Map<string, Addon[]>();

  for (const row of listAddonRows(database)) {
    const list = addonsByGroup.get(row.group_id) ?? [];
    list.push(mapAddon(row));
    addonsByGroup.set(row.group_id, list);
  }

  return groups.map((group) => mapGroup(group, addonsByGroup.get(group.id) ?? []));
}

export function getAddonGroup(database: SqliteDatabase, id: string): AddonGroup | undefined {
  const row = getAddonGroupRow(database, id);
  if (!row) return undefined;
  return mapGroup(row, listAddonRows(database, id).map(mapAddon));
}

export function findAddonGroupByName(
  database: SqliteDatabase,
  name: string,
): AddonGroup | undefined {
  const row = database
    .prepare("SELECT * FROM addon_groups WHERE name = ? COLLATE NOCASE")
    .get(name.trim()) as AddonGroupRow | undefined;
  if (!row) return undefined;
  return mapGroup(row, listAddonRows(database, row.id).map(mapAddon));
}

export function createAddonGroup(
  database: SqliteDatabase,
  input: unknown,
  context: CatalogMutationContext,
): AddonGroup {
  const parsed = parseCreateAddonGroup(input);
  const timestamp = (context.now ?? new Date()).toISOString();
  const row: AddonGroupRow = {
    id: randomUUID(),
    name: parsed.name,
    description: parsed.description,
    required: parsed.required ? 1 : 0,
    min_selections: parsed.minSelections,
    max_selections: parsed.maxSelections,
    sort_order: parsed.sortOrder,
    active: parsed.active ? 1 : 0,
    created_at: timestamp,
    updated_at: timestamp,
  };

  try {
    database.transaction(() => {
      database
        .prepare(
          `INSERT INTO addon_groups (
            id, name, description, required, min_selections, max_selections,
            sort_order, active, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          row.id,
          row.name,
          row.description,
          row.required,
          row.min_selections,
          row.max_selections,
          row.sort_order,
          row.active,
          row.created_at,
          row.updated_at,
        );
      recordAuditEvent(database, {
        actor: context.actor,
        action: "addon_group.created",
        entityType: "addon_group",
        entityId: row.id,
        metadata: { name: row.name },
        operationId: context.operationId,
        createdAt: timestamp,
      });
    })();
  } catch (error) {
    if (isUniqueConstraint(error)) {
      throw new ServiceError(409, "addon_group_name_taken", "Add-on group name is already in use");
    }
    throw error;
  }

  return mapGroup(row, []);
}

export function updateAddonGroup(
  database: SqliteDatabase,
  groupId: string,
  input: unknown,
  context: CatalogMutationContext,
): AddonGroup {
  const patch = parseUpdateAddonGroup(input);
  const existing = getAddonGroup(database, groupId);
  if (!existing) {
    throw new ServiceError(404, "addon_group_not_found", "Add-on group not found");
  }

  const next: AddonGroup = { ...existing, ...patch };
  const boundsIssues = validateGroupSelections(next.minSelections, next.maxSelections);
  if (boundsIssues.length > 0) throw new ValidationError(boundsIssues);

  const timestamp = (context.now ?? new Date()).toISOString();
  next.updatedAt = timestamp;

  try {
    database.transaction(() => {
      database
        .prepare(
          `UPDATE addon_groups SET
            name = ?, description = ?, required = ?, min_selections = ?, max_selections = ?,
            sort_order = ?, active = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(
          next.name,
          next.description,
          next.required ? 1 : 0,
          next.minSelections,
          next.maxSelections,
          next.sortOrder,
          next.active ? 1 : 0,
          next.updatedAt,
          groupId,
        );
      recordAuditEvent(database, {
        actor: context.actor,
        action: "addon_group.updated",
        entityType: "addon_group",
        entityId: groupId,
        metadata: { changed: Object.keys(patch), name: next.name },
        operationId: context.operationId,
        createdAt: timestamp,
      });
    })();
  } catch (error) {
    if (isUniqueConstraint(error)) {
      throw new ServiceError(409, "addon_group_name_taken", "Add-on group name is already in use");
    }
    throw error;
  }

  return next;
}

export function deleteAddonGroup(
  database: SqliteDatabase,
  groupId: string,
  context: CatalogMutationContext,
): void {
  const existing = getAddonGroup(database, groupId);
  if (!existing) {
    throw new ServiceError(404, "addon_group_not_found", "Add-on group not found");
  }

  const timestamp = (context.now ?? new Date()).toISOString();
  database.transaction(() => {
    database.prepare("DELETE FROM addon_groups WHERE id = ?").run(groupId);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "addon_group.deleted",
      entityType: "addon_group",
      entityId: groupId,
      metadata: { name: existing.name },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();
}

function getAddonRow(
  database: SqliteDatabase,
  groupId: string,
  addonId: string,
): AddonRow | undefined {
  return database
    .prepare("SELECT * FROM addons WHERE id = ? AND group_id = ?")
    .get(addonId, groupId) as AddonRow | undefined;
}

export function createAddon(
  database: SqliteDatabase,
  groupId: string,
  input: unknown,
  context: CatalogMutationContext,
): Addon {
  const parsed = parseCreateAddon(input);
  if (!getAddonGroupRow(database, groupId)) {
    throw new ServiceError(404, "addon_group_not_found", "Add-on group not found");
  }

  const timestamp = (context.now ?? new Date()).toISOString();
  const row: AddonRow = {
    id: randomUUID(),
    group_id: groupId,
    name: parsed.name,
    price_minor: parsed.priceMinor,
    sort_order: parsed.sortOrder,
    active: parsed.active ? 1 : 0,
    created_at: timestamp,
    updated_at: timestamp,
  };

  database.transaction(() => {
    database
      .prepare(
        `INSERT INTO addons (
          id, group_id, name, price_minor, sort_order, active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        row.id,
        row.group_id,
        row.name,
        row.price_minor,
        row.sort_order,
        row.active,
        row.created_at,
        row.updated_at,
      );
    recordAuditEvent(database, {
      actor: context.actor,
      action: "addon.created",
      entityType: "addon",
      entityId: row.id,
      metadata: { groupId, name: row.name },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();

  return mapAddon(row);
}

export function updateAddon(
  database: SqliteDatabase,
  groupId: string,
  addonId: string,
  input: unknown,
  context: CatalogMutationContext,
): Addon {
  const patch = parseUpdateAddon(input);
  const existing = getAddonRow(database, groupId, addonId);
  if (!existing) throw new ServiceError(404, "addon_not_found", "Add-on not found");

  const next: Addon = {
    ...mapAddon(existing),
    ...patch,
    updatedAt: (context.now ?? new Date()).toISOString(),
  };

  database.transaction(() => {
    database
      .prepare(
        `UPDATE addons
         SET name = ?, price_minor = ?, sort_order = ?, active = ?, updated_at = ?
         WHERE id = ? AND group_id = ?`,
      )
      .run(
        next.name,
        next.priceMinor,
        next.sortOrder,
        next.active ? 1 : 0,
        next.updatedAt,
        addonId,
        groupId,
      );
    recordAuditEvent(database, {
      actor: context.actor,
      action: "addon.updated",
      entityType: "addon",
      entityId: addonId,
      metadata: { groupId, changed: Object.keys(patch), name: next.name },
      operationId: context.operationId,
      createdAt: next.updatedAt,
    });
  })();

  return next;
}

export function deleteAddon(
  database: SqliteDatabase,
  groupId: string,
  addonId: string,
  context: CatalogMutationContext,
): void {
  const existing = getAddonRow(database, groupId, addonId);
  if (!existing) throw new ServiceError(404, "addon_not_found", "Add-on not found");

  const timestamp = (context.now ?? new Date()).toISOString();
  database.transaction(() => {
    database.prepare("DELETE FROM addons WHERE id = ? AND group_id = ?").run(addonId, groupId);
    recordAuditEvent(database, {
      actor: context.actor,
      action: "addon.deleted",
      entityType: "addon",
      entityId: addonId,
      metadata: { groupId, name: existing.name },
      operationId: context.operationId,
      createdAt: timestamp,
    });
  })();
}
