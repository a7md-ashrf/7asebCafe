import { apiClient, type ApiClient } from "./api-client";
import type { UserRole } from "./auth-types";

export interface AuditActor {
  id: string;
  username: string;
  role: UserRole;
}

export interface AuditEvent {
  id: number;
  createdAt: string;
  actor: AuditActor | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  metadata: Record<string, unknown>;
  operationId: string | null;
}

export interface AuditListOptions {
  limit?: number;
  beforeId?: number;
}

export function createAuditApi(client: ApiClient = apiClient) {
  return {
    async list(options: AuditListOptions = {}): Promise<AuditEvent[]> {
      const query = new URLSearchParams();
      if (options.limit !== undefined) query.set("limit", String(options.limit));
      if (options.beforeId !== undefined) query.set("beforeId", String(options.beforeId));
      const queryString = query.toString();
      const path = queryString ? `/api/audit?${queryString}` : "/api/audit";
      const response = await client.request<{ events: AuditEvent[] }>(path);
      return response.events;
    },
  };
}

export const auditApi = createAuditApi();
