import { apiClient, type ApiClient } from "./api-client";

export interface StoreProfile {
  storeName: string;
  currency: string;
  locale: "ar" | "en";
  timezone: string;
  taxEnabled: boolean;
  taxRate: number;
}

export interface StoreApi {
  getProfile(): Promise<StoreProfile>;
}

export function createStoreApi(client: ApiClient = apiClient): StoreApi {
  return {
    async getProfile() {
      const response = await client.request<{ profile: StoreProfile }>("/api/store/profile");
      return response.profile;
    },
  };
}

export const storeApi = createStoreApi();
