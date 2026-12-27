import { apiClient, type ApiClient } from "./api-client";
import type { PaymentMethodKind } from "./orders-api";

export interface PaymentMethod {
  id: string;
  name: string;
  kind: PaymentMethodKind;
  active: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentMethodInput {
  name: string;
  kind: PaymentMethodKind;
  active?: boolean;
  sortOrder?: number;
}

export type PaymentMethodPatch = Partial<PaymentMethodInput>;

export function createPaymentMethodsApi(client: ApiClient = apiClient) {
  return {
    async list(): Promise<PaymentMethod[]> {
      const response = await client.request<{ methods: PaymentMethod[] }>("/api/payment-methods");
      return response.methods;
    },
    async create(input: PaymentMethodInput): Promise<PaymentMethod> {
      const response = await client.request<{ method: PaymentMethod }>("/api/payment-methods", {
        method: "POST",
        body: input,
      });
      return response.method;
    },
    async update(methodId: string, patch: PaymentMethodPatch): Promise<PaymentMethod> {
      const response = await client.request<{ method: PaymentMethod }>(
        `/api/payment-methods/${encodeURIComponent(methodId)}`,
        { method: "PATCH", body: patch },
      );
      return response.method;
    },
    async remove(methodId: string): Promise<void> {
      await client.request<{ ok: true }>(`/api/payment-methods/${encodeURIComponent(methodId)}`, {
        method: "DELETE",
      });
    },
  };
}

export const paymentMethodsApi = createPaymentMethodsApi();
