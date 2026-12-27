import { apiClient, type ApiClient } from "./api-client";

export interface AppSettings {
  storeName: string;
  locale: "ar" | "en";
  currency: string;
  country: string;
  timezone: string;
  taxEnabled: boolean;
  taxRate: number;
  setupCompleted: boolean;
}

export type SettingsPatch = Partial<AppSettings>;

export interface SettingsApi {
  get(): Promise<AppSettings>;
  update(patch: SettingsPatch): Promise<AppSettings>;
}

export function createSettingsApi(client: ApiClient = apiClient): SettingsApi {
  return {
    async get() {
      const response = await client.request<{ settings: AppSettings }>("/api/settings");
      return response.settings;
    },
    async update(patch) {
      const response = await client.request<{ settings: AppSettings }>("/api/settings", {
        method: "PATCH",
        body: patch,
      });
      return response.settings;
    },
  };
}

export const settingsApi = createSettingsApi();
