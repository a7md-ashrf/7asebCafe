import { apiClient, type ApiClient } from "./api-client";

export const INVENTORY_MOVEMENT_TYPES = [
  "opening",
  "purchase",
  "adjustment",
  "waste",
  "usage",
] as const;
export type InventoryMovementType = (typeof INVENTORY_MOVEMENT_TYPES)[number];

export const INVENTORY_MANUAL_MOVEMENT_TYPES = ["purchase", "adjustment", "waste"] as const;
export type ManualInventoryMovementType = (typeof INVENTORY_MANUAL_MOVEMENT_TYPES)[number];

export const INVENTORY_STOCK_STATUSES = ["ok", "low", "out"] as const;
export type InventoryStockStatus = (typeof INVENTORY_STOCK_STATUSES)[number];

export interface Supplier {
  id: string;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  notes: string;
  active: boolean;
  itemsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierInput {
  name: string;
  contactName: string;
  phone: string;
  email: string;
  notes: string;
  active: boolean;
}

export type SupplierPatch = Partial<SupplierInput>;

export interface SupplierListQuery {
  search?: string;
  active?: boolean;
}

export interface InventoryItem {
  id: string;
  name: string;
  unit: string;
  supplierId: string | null;
  supplierName: string | null;
  stockMilli: number;
  reorderLevelMilli: number;
  active: boolean;
  notes: string;
  stockStatus: InventoryStockStatus;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryItemInput {
  name: string;
  unit: string;
  supplierId: string | null;
  reorderLevelMilli: number;
  openingStockMilli: number;
  notes: string;
  active: boolean;
}

export interface InventoryItemPatch {
  name?: string;
  unit?: string;
  supplierId?: string | null;
  reorderLevelMilli?: number;
  notes?: string;
  active?: boolean;
}

export interface InventoryListQuery {
  search?: string;
  active?: boolean;
}

export interface InventoryMovement {
  id: string;
  itemId: string;
  itemName: string;
  itemUnit: string;
  movementType: InventoryMovementType;
  quantityDeltaMilli: number;
  note: string;
  orderId: string | null;
  createdByUserId: string | null;
  createdAt: string;
}

export interface InventoryMovementInput {
  type: ManualInventoryMovementType;
  quantityMilli: number;
  note: string;
}

export interface InventoryMovementListQuery {
  itemId?: string;
  type?: InventoryMovementType;
  limit?: number;
}

export interface RecipeLine {
  itemId: string;
  itemName: string;
  itemUnit: string;
  quantityMilli: number;
}

export interface ProductRecipe {
  productId: string;
  productName: string;
  productActive: boolean;
  lines: RecipeLine[];
}

export interface RecipeItemInput {
  itemId: string;
  quantityMilli: number;
}

export interface RecipeInput {
  items: RecipeItemInput[];
}

function searchQueryString(query: { search?: string; active?: boolean }): string {
  const params = new URLSearchParams();
  if (query.search) params.set("search", query.search);
  if (query.active !== undefined) params.set("active", String(query.active));
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

function movementQueryString(query: InventoryMovementListQuery): string {
  const params = new URLSearchParams();
  if (query.itemId) params.set("itemId", query.itemId);
  if (query.type) params.set("type", query.type);
  if (query.limit !== undefined) params.set("limit", String(query.limit));
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export function createInventoryApi(client: ApiClient = apiClient) {
  return {
    async listSuppliers(query: SupplierListQuery = {}): Promise<Supplier[]> {
      const response = await client.request<{ suppliers: Supplier[] }>(
        `/api/inventory/suppliers${searchQueryString(query)}`,
      );
      return response.suppliers;
    },
    async createSupplier(input: SupplierInput): Promise<Supplier> {
      const response = await client.request<{ supplier: Supplier }>("/api/inventory/suppliers", {
        method: "POST",
        body: input,
      });
      return response.supplier;
    },
    async updateSupplier(supplierId: string, patch: SupplierPatch): Promise<Supplier> {
      const response = await client.request<{ supplier: Supplier }>(
        `/api/inventory/suppliers/${encodeURIComponent(supplierId)}`,
        { method: "PATCH", body: patch },
      );
      return response.supplier;
    },
    async deleteSupplier(supplierId: string): Promise<void> {
      await client.request<{ ok: true }>(
        `/api/inventory/suppliers/${encodeURIComponent(supplierId)}`,
        { method: "DELETE" },
      );
    },
    async listItems(query: InventoryListQuery = {}): Promise<InventoryItem[]> {
      const response = await client.request<{ items: InventoryItem[] }>(
        `/api/inventory/items${searchQueryString(query)}`,
      );
      return response.items;
    },
    async getItem(itemId: string): Promise<InventoryItem> {
      const response = await client.request<{ item: InventoryItem }>(
        `/api/inventory/items/${encodeURIComponent(itemId)}`,
      );
      return response.item;
    },
    async createItem(input: InventoryItemInput): Promise<InventoryItem> {
      const response = await client.request<{ item: InventoryItem }>("/api/inventory/items", {
        method: "POST",
        body: input,
      });
      return response.item;
    },
    async updateItem(itemId: string, patch: InventoryItemPatch): Promise<InventoryItem> {
      const response = await client.request<{ item: InventoryItem }>(
        `/api/inventory/items/${encodeURIComponent(itemId)}`,
        { method: "PATCH", body: patch },
      );
      return response.item;
    },
    async deleteItem(itemId: string): Promise<void> {
      await client.request<{ ok: true }>(`/api/inventory/items/${encodeURIComponent(itemId)}`, {
        method: "DELETE",
      });
    },
    async recordMovement(
      itemId: string,
      input: InventoryMovementInput,
    ): Promise<{ item: InventoryItem; movement: InventoryMovement }> {
      return client.request<{ item: InventoryItem; movement: InventoryMovement }>(
        `/api/inventory/items/${encodeURIComponent(itemId)}/movements`,
        { method: "POST", body: input },
      );
    },
    async listMovements(query: InventoryMovementListQuery = {}): Promise<InventoryMovement[]> {
      const response = await client.request<{ movements: InventoryMovement[] }>(
        `/api/inventory/movements${movementQueryString(query)}`,
      );
      return response.movements;
    },
    async listRecipes(): Promise<ProductRecipe[]> {
      const response = await client.request<{ recipes: ProductRecipe[] }>("/api/inventory/recipes");
      return response.recipes;
    },
    async saveRecipe(productId: string, input: RecipeInput): Promise<ProductRecipe> {
      const response = await client.request<{ recipe: ProductRecipe }>(
        `/api/inventory/recipes/${encodeURIComponent(productId)}`,
        { method: "PUT", body: input },
      );
      return response.recipe;
    },
  };
}

export const inventoryApi = createInventoryApi();
