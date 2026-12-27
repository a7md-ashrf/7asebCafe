import { apiClient, type ApiClient } from "./api-client";

export interface Category {
  id: string;
  name: string;
  sortOrder: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductVariant {
  id: string;
  productId: string;
  name: string;
  priceMinor: number;
  sortOrder: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Addon {
  id: string;
  groupId: string;
  name: string;
  priceMinor: number;
  sortOrder: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AddonGroup {
  id: string;
  name: string;
  description: string;
  required: boolean;
  minSelections: number;
  maxSelections: number | null;
  sortOrder: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  addons: Addon[];
}

export interface Product {
  id: string;
  name: string;
  description: string;
  sku: string | null;
  categoryId: string | null;
  priceMinor: number;
  sortOrder: number;
  active: boolean;
  imageUrl: string | null;
  createdAt: string;
  updatedAt: string;
  variants: ProductVariant[];
  addonGroupIds: string[];
}

export interface CategoryInput {
  name: string;
  sortOrder?: number;
  active?: boolean;
}

export type CategoryPatch = Partial<CategoryInput>;

export interface AddonGroupInput {
  name: string;
  description?: string;
  required?: boolean;
  minSelections?: number;
  maxSelections?: number | null;
  sortOrder?: number;
  active?: boolean;
}

export type AddonGroupPatch = Partial<AddonGroupInput>;

export interface AddonInput {
  name: string;
  priceMinor: number;
  sortOrder?: number;
  active?: boolean;
}

export type AddonPatch = Partial<AddonInput>;

export interface ProductInput {
  name: string;
  description?: string;
  sku?: string | null;
  categoryId?: string | null;
  priceMinor: number;
  sortOrder?: number;
  active?: boolean;
}

export type ProductPatch = Partial<ProductInput>;

export interface VariantInput {
  name: string;
  priceMinor: number;
  sortOrder?: number;
  active?: boolean;
}

export type VariantPatch = Partial<VariantInput>;

export interface ProductListQuery {
  search?: string;
  categoryId?: string;
  active?: boolean;
}

export interface CsvFile {
  fileName: string;
  csv: string;
}

export interface CsvImportResult {
  created: number;
  updated: number;
}

function productQueryString(query: ProductListQuery): string {
  const params = new URLSearchParams();
  if (query.search) params.set("search", query.search);
  if (query.categoryId) params.set("categoryId", query.categoryId);
  if (query.active !== undefined) params.set("active", String(query.active));
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export function createCatalogApi(client: ApiClient = apiClient) {
  return {
    async listCategories(): Promise<Category[]> {
      const response = await client.request<{ categories: Category[] }>("/api/catalog/categories");
      return response.categories;
    },
    async createCategory(input: CategoryInput): Promise<Category> {
      const response = await client.request<{ category: Category }>("/api/catalog/categories", {
        method: "POST",
        body: input,
      });
      return response.category;
    },
    async updateCategory(categoryId: string, patch: CategoryPatch): Promise<Category> {
      const response = await client.request<{ category: Category }>(
        `/api/catalog/categories/${encodeURIComponent(categoryId)}`,
        { method: "PATCH", body: patch },
      );
      return response.category;
    },
    async deleteCategory(categoryId: string): Promise<void> {
      await client.request<{ ok: true }>(
        `/api/catalog/categories/${encodeURIComponent(categoryId)}`,
        { method: "DELETE" },
      );
    },
    exportCategories(): Promise<CsvFile> {
      return client.request<CsvFile>("/api/catalog/categories/export");
    },
    async importCategories(csv: string): Promise<CsvImportResult> {
      const response = await client.request<{ result: CsvImportResult }>(
        "/api/catalog/categories/import",
        { method: "POST", body: { csv } },
      );
      return response.result;
    },

    async listAddonGroups(): Promise<AddonGroup[]> {
      const response = await client.request<{ groups: AddonGroup[] }>("/api/catalog/addon-groups");
      return response.groups;
    },
    async createAddonGroup(input: AddonGroupInput): Promise<AddonGroup> {
      const response = await client.request<{ group: AddonGroup }>("/api/catalog/addon-groups", {
        method: "POST",
        body: input,
      });
      return response.group;
    },
    async updateAddonGroup(groupId: string, patch: AddonGroupPatch): Promise<AddonGroup> {
      const response = await client.request<{ group: AddonGroup }>(
        `/api/catalog/addon-groups/${encodeURIComponent(groupId)}`,
        { method: "PATCH", body: patch },
      );
      return response.group;
    },
    async deleteAddonGroup(groupId: string): Promise<void> {
      await client.request<{ ok: true }>(
        `/api/catalog/addon-groups/${encodeURIComponent(groupId)}`,
        { method: "DELETE" },
      );
    },
    async createAddon(groupId: string, input: AddonInput): Promise<Addon> {
      const response = await client.request<{ addon: Addon }>(
        `/api/catalog/addon-groups/${encodeURIComponent(groupId)}/addons`,
        { method: "POST", body: input },
      );
      return response.addon;
    },
    async updateAddon(groupId: string, addonId: string, patch: AddonPatch): Promise<Addon> {
      const response = await client.request<{ addon: Addon }>(
        `/api/catalog/addon-groups/${encodeURIComponent(groupId)}/addons/${encodeURIComponent(addonId)}`,
        { method: "PATCH", body: patch },
      );
      return response.addon;
    },
    async deleteAddon(groupId: string, addonId: string): Promise<void> {
      await client.request<{ ok: true }>(
        `/api/catalog/addon-groups/${encodeURIComponent(groupId)}/addons/${encodeURIComponent(addonId)}`,
        { method: "DELETE" },
      );
    },
    exportAddonGroups(): Promise<CsvFile> {
      return client.request<CsvFile>("/api/catalog/addon-groups/export");
    },
    async importAddonGroups(csv: string): Promise<CsvImportResult> {
      const response = await client.request<{ result: CsvImportResult }>(
        "/api/catalog/addon-groups/import",
        { method: "POST", body: { csv } },
      );
      return response.result;
    },

    async listProducts(query: ProductListQuery = {}): Promise<Product[]> {
      const response = await client.request<{ products: Product[] }>(
        `/api/catalog/products${productQueryString(query)}`,
      );
      return response.products;
    },
    async getProduct(productId: string): Promise<Product> {
      const response = await client.request<{ product: Product }>(
        `/api/catalog/products/${encodeURIComponent(productId)}`,
      );
      return response.product;
    },
    async createProduct(input: ProductInput): Promise<Product> {
      const response = await client.request<{ product: Product }>("/api/catalog/products", {
        method: "POST",
        body: input,
      });
      return response.product;
    },
    async updateProduct(productId: string, patch: ProductPatch): Promise<Product> {
      const response = await client.request<{ product: Product }>(
        `/api/catalog/products/${encodeURIComponent(productId)}`,
        { method: "PATCH", body: patch },
      );
      return response.product;
    },
    async deleteProduct(productId: string): Promise<void> {
      await client.request<{ ok: true }>(`/api/catalog/products/${encodeURIComponent(productId)}`, {
        method: "DELETE",
      });
    },
    async createVariant(productId: string, input: VariantInput): Promise<ProductVariant> {
      const response = await client.request<{ variant: ProductVariant }>(
        `/api/catalog/products/${encodeURIComponent(productId)}/variants`,
        { method: "POST", body: input },
      );
      return response.variant;
    },
    async updateVariant(
      productId: string,
      variantId: string,
      patch: VariantPatch,
    ): Promise<ProductVariant> {
      const response = await client.request<{ variant: ProductVariant }>(
        `/api/catalog/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}`,
        { method: "PATCH", body: patch },
      );
      return response.variant;
    },
    async deleteVariant(productId: string, variantId: string): Promise<void> {
      await client.request<{ ok: true }>(
        `/api/catalog/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}`,
        { method: "DELETE" },
      );
    },
    async setProductAddonGroups(productId: string, addonGroupIds: string[]): Promise<Product> {
      const response = await client.request<{ product: Product }>(
        `/api/catalog/products/${encodeURIComponent(productId)}/addon-groups`,
        { method: "PUT", body: { addonGroupIds } },
      );
      return response.product;
    },
    async setProductImage(productId: string, dataUrl: string): Promise<Product> {
      const response = await client.request<{ product: Product }>(
        `/api/catalog/products/${encodeURIComponent(productId)}/image`,
        { method: "PUT", body: { dataUrl } },
      );
      return response.product;
    },
    async removeProductImage(productId: string): Promise<Product> {
      const response = await client.request<{ product: Product }>(
        `/api/catalog/products/${encodeURIComponent(productId)}/image`,
        { method: "DELETE" },
      );
      return response.product;
    },
    exportProducts(): Promise<CsvFile> {
      return client.request<CsvFile>("/api/catalog/products/export");
    },
    async importProducts(csv: string): Promise<CsvImportResult> {
      const response = await client.request<{ result: CsvImportResult }>(
        "/api/catalog/products/import",
        { method: "POST", body: { csv } },
      );
      return response.result;
    },
  };
}

export const catalogApi = createCatalogApi();
