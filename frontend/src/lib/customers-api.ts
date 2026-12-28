import { apiClient, type ApiClient } from "./api-client";

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  notes: string;
  active: boolean;
  loyaltyPoints: number;
  completedOrdersCount: number;
  totalSpentMinor: number;
  lastOrderAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LoyaltyEntry {
  id: string;
  customerId: string;
  orderId: string | null;
  points: number;
  reason: string;
  createdByUserId: string | null;
  createdAt: string;
}

export interface CustomerDetail extends Customer {
  loyaltyEntries: LoyaltyEntry[];
}

export interface CustomerInput {
  name: string;
  phone: string;
  email?: string;
  notes?: string;
  active?: boolean;
}

export type CustomerPatch = Partial<CustomerInput>;

export interface CustomerListQuery {
  search?: string;
  active?: boolean;
}

export interface LoyaltyAdjustmentInput {
  points: number;
  reason: string;
}

function customerListQueryString(query: CustomerListQuery): string {
  const params = new URLSearchParams();
  if (query.search) params.set("search", query.search);
  if (query.active !== undefined) params.set("active", String(query.active));
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export function createCustomersApi(client: ApiClient = apiClient) {
  return {
    async list(query: CustomerListQuery = {}): Promise<Customer[]> {
      const response = await client.request<{ customers: Customer[] }>(
        `/api/customers${customerListQueryString(query)}`,
      );
      return response.customers;
    },
    async get(customerId: string): Promise<CustomerDetail> {
      const response = await client.request<{ customer: CustomerDetail }>(
        `/api/customers/${encodeURIComponent(customerId)}`,
      );
      return response.customer;
    },
    async create(input: CustomerInput): Promise<CustomerDetail> {
      const response = await client.request<{ customer: CustomerDetail }>("/api/customers", {
        method: "POST",
        body: input,
      });
      return response.customer;
    },
    async update(customerId: string, patch: CustomerPatch): Promise<CustomerDetail> {
      const response = await client.request<{ customer: CustomerDetail }>(
        `/api/customers/${encodeURIComponent(customerId)}`,
        { method: "PATCH", body: patch },
      );
      return response.customer;
    },
    async remove(customerId: string): Promise<void> {
      await client.request<{ ok: true }>(`/api/customers/${encodeURIComponent(customerId)}`, {
        method: "DELETE",
      });
    },
    async adjustLoyalty(
      customerId: string,
      input: LoyaltyAdjustmentInput,
    ): Promise<CustomerDetail> {
      const response = await client.request<{ customer: CustomerDetail }>(
        `/api/customers/${encodeURIComponent(customerId)}/loyalty`,
        { method: "POST", body: input },
      );
      return response.customer;
    },
  };
}

export const customersApi = createCustomersApi();
