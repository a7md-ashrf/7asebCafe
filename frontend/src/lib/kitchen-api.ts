import { apiClient, type ApiClient } from "./api-client";
import type { KitchenItemStatus, OrderType } from "./orders-api";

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

export function createKitchenApi(client: ApiClient = apiClient) {
  return {
    async listTickets(): Promise<KitchenTicket[]> {
      const response = await client.request<{ tickets: KitchenTicket[] }>("/api/kitchen/tickets");
      return response.tickets;
    },
    async updateTicketItems(
      orderId: string,
      input: UpdateKitchenItemsInput,
    ): Promise<KitchenTicket | null> {
      const response = await client.request<{ ticket: KitchenTicket | null }>(
        `/api/kitchen/tickets/${encodeURIComponent(orderId)}/items`,
        { method: "PATCH", body: input },
      );
      return response.ticket;
    },
  };
}

export const kitchenApi = createKitchenApi();
