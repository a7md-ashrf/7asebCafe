import { ValidationError, type ValidationIssue } from "./errors";
import { KITCHEN_ITEM_STATUSES, type KitchenItemStatus, type OrderType } from "./orders";

export interface KitchenTicketAddon {
  name: string;
  quantity: number;
}

export interface KitchenTicketItem {
  id: string;
  productName: string;
  variantName: string | null;
  quantity: number;
  notes: string;
  addons: KitchenTicketAddon[];
  kitchenStatus: KitchenItemStatus;
  kitchenUpdatedAt: string | null;
  sortOrder: number;
}

export interface KitchenTicket {
  orderId: string;
  orderNumber: number;
  orderType: OrderType;
  tableId: string | null;
  tableName: string | null;
  notes: string;
  paid: boolean;
  createdAt: string;
  items: KitchenTicketItem[];
}

export interface UpdateKitchenItemsInput {
  itemIds: string[];
  kitchenStatus: KitchenItemStatus;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseUpdateKitchenItemsInput(input: unknown): UpdateKitchenItemsInput {
  if (!isRecord(input)) {
    throw new ValidationError([{ field: "kitchen", message: "Payload must be a JSON object" }]);
  }
  const issues: ValidationIssue[] = [];
  for (const key of Object.keys(input)) {
    if (key !== "itemIds" && key !== "kitchenStatus") {
      issues.push({ field: key, message: "Unknown field" });
    }
  }

  let kitchenStatus: KitchenItemStatus | undefined;
  if (
    typeof input.kitchenStatus !== "string" ||
    !(KITCHEN_ITEM_STATUSES as readonly string[]).includes(input.kitchenStatus)
  ) {
    issues.push({
      field: "kitchenStatus",
      message: `Must be one of: ${KITCHEN_ITEM_STATUSES.join(", ")}`,
    });
  } else {
    kitchenStatus = input.kitchenStatus as KitchenItemStatus;
  }

  const itemIds: string[] = [];
  if (!Array.isArray(input.itemIds)) {
    issues.push({ field: "itemIds", message: "Must be an array" });
  } else if (input.itemIds.length < 1 || input.itemIds.length > 100) {
    issues.push({ field: "itemIds", message: "Must contain between 1 and 100 items" });
  } else {
    const seen = new Set<string>();
    input.itemIds.forEach((entry, index) => {
      const field = `itemIds[${index}]`;
      if (typeof entry !== "string") {
        issues.push({ field, message: "Must be a string" });
        return;
      }
      const trimmed = entry.trim();
      if (trimmed.length < 1 || trimmed.length > 64) {
        issues.push({ field, message: "Must be between 1 and 64 characters" });
        return;
      }
      if (seen.has(trimmed)) {
        issues.push({ field, message: "Duplicate item id" });
        return;
      }
      seen.add(trimmed);
      itemIds.push(trimmed);
    });
  }

  if (issues.length > 0) throw new ValidationError(issues);
  return { itemIds, kitchenStatus: kitchenStatus as KitchenItemStatus };
}
