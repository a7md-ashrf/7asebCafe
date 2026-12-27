import { apiClient, type ApiClient } from "./api-client";
import type { CreateUserInput, PublicUser, UpdateUserInput } from "./auth-types";

export function createUsersApi(client: ApiClient = apiClient) {
  return {
    async list(): Promise<PublicUser[]> {
      const response = await client.request<{ users: PublicUser[] }>("/api/users");
      return response.users;
    },

    async create(input: CreateUserInput): Promise<PublicUser> {
      const response = await client.request<{ user: PublicUser }>("/api/users", {
        method: "POST",
        body: input,
      });
      return response.user;
    },

    async update(userId: string, input: UpdateUserInput): Promise<PublicUser> {
      const response = await client.request<{ user: PublicUser }>(
        `/api/users/${encodeURIComponent(userId)}`,
        {
          method: "PATCH",
          body: input,
        },
      );
      return response.user;
    },
  };
}

export const usersApi = createUsersApi();
