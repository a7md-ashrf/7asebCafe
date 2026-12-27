import { apiClient, type ApiClient } from "./api-client";
import type {
  AuthStatus,
  MeResponse,
  PublicUser,
  QuickSwitchUser,
  SessionResponse,
  SetupPayload,
} from "./auth-types";
import type { AppSettings } from "./settings-api";

export function createAuthApi(client: ApiClient = apiClient) {
  return {
    getStatus(): Promise<AuthStatus> {
      return client.request<AuthStatus>("/api/auth/status");
    },

    setup(payload: SetupPayload): Promise<{ settings: AppSettings; user: PublicUser }> {
      return client.request<{ settings: AppSettings; user: PublicUser }>("/api/auth/setup", {
        method: "POST",
        body: payload,
      });
    },

    login(username: string, password: string): Promise<SessionResponse> {
      return client.request<SessionResponse>("/api/auth/login", {
        method: "POST",
        body: { username, password },
      });
    },

    logout(): Promise<{ ok: true }> {
      return client.request<{ ok: true }>("/api/auth/logout", { method: "POST" });
    },

    me(): Promise<MeResponse> {
      return client.request<MeResponse>("/api/auth/me");
    },

    async listQuickSwitchUsers(): Promise<QuickSwitchUser[]> {
      const response = await client.request<{ users: QuickSwitchUser[] }>(
        "/api/auth/quick-switch/users",
      );
      return response.users;
    },

    quickSwitch(userId: string, pin: string): Promise<SessionResponse> {
      return client.request<SessionResponse>("/api/auth/quick-switch", {
        method: "POST",
        body: { userId, pin },
      });
    },

    setMasterPin(pin: string): Promise<{ ok: true }> {
      return client.request<{ ok: true }>("/api/auth/master-pin", {
        method: "PUT",
        body: { pin },
      });
    },

    verifyMasterPin(pin: string): Promise<{ ok: true }> {
      return client.request<{ ok: true }>("/api/auth/master-pin/verify", {
        method: "POST",
        body: { pin },
      });
    },
  };
}

export const authApi = createAuthApi();
