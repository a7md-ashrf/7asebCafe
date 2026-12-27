import { apiClient, type ApiClient } from "./api-client";

export type TableStatus = "available" | "occupied" | "inactive";

export interface Floor {
  id: string;
  name: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface TableActiveOrder {
  id: string;
  orderNumber: number;
  status: "open" | "held";
}

export interface DiningTable {
  id: string;
  floorId: string;
  floorName: string;
  name: string;
  seats: number;
  sortOrder: number;
  active: boolean;
  status: TableStatus;
  activeOrder: TableActiveOrder | null;
  createdAt: string;
  updatedAt: string;
}

export interface FloorInput {
  name: string;
  sortOrder?: number;
}

export type FloorPatch = Partial<FloorInput>;

export interface TableInput {
  floorId: string;
  name: string;
  seats?: number;
  sortOrder?: number;
  active?: boolean;
}

export type TablePatch = Partial<TableInput>;

export function createTablesApi(client: ApiClient = apiClient) {
  return {
    async listFloors(): Promise<Floor[]> {
      const response = await client.request<{ floors: Floor[] }>("/api/tables/floors");
      return response.floors;
    },
    async createFloor(input: FloorInput): Promise<Floor> {
      const response = await client.request<{ floor: Floor }>("/api/tables/floors", {
        method: "POST",
        body: input,
      });
      return response.floor;
    },
    async updateFloor(floorId: string, patch: FloorPatch): Promise<Floor> {
      const response = await client.request<{ floor: Floor }>(
        `/api/tables/floors/${encodeURIComponent(floorId)}`,
        { method: "PATCH", body: patch },
      );
      return response.floor;
    },
    async removeFloor(floorId: string): Promise<void> {
      await client.request<{ ok: true }>(`/api/tables/floors/${encodeURIComponent(floorId)}`, {
        method: "DELETE",
      });
    },
    async listTables(): Promise<DiningTable[]> {
      const response = await client.request<{ tables: DiningTable[] }>("/api/tables/tables");
      return response.tables;
    },
    async createTable(input: TableInput): Promise<DiningTable> {
      const response = await client.request<{ table: DiningTable }>("/api/tables/tables", {
        method: "POST",
        body: input,
      });
      return response.table;
    },
    async updateTable(tableId: string, patch: TablePatch): Promise<DiningTable> {
      const response = await client.request<{ table: DiningTable }>(
        `/api/tables/tables/${encodeURIComponent(tableId)}`,
        { method: "PATCH", body: patch },
      );
      return response.table;
    },
    async removeTable(tableId: string): Promise<void> {
      await client.request<{ ok: true }>(`/api/tables/tables/${encodeURIComponent(tableId)}`, {
        method: "DELETE",
      });
    },
  };
}

export const tablesApi = createTablesApi();
