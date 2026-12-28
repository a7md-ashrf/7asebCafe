import { apiClient, type ApiClient } from "./api-client";
import type { Adjustment } from "./orders-api";

export interface Coupon {
  id: string;
  code: string;
  adjustment: Adjustment;
  minSubtotalMinor: number;
  maxUses: number | null;
  active: boolean;
  uses: number;
  createdAt: string;
  updatedAt: string;
}

export interface CouponInput {
  code: string;
  adjustment: Adjustment;
  minSubtotalMinor?: number;
  maxUses?: number | null;
  active?: boolean;
}

export function createCouponsApi(client: ApiClient = apiClient) {
  return {
    async list(): Promise<Coupon[]> {
      const response = await client.request<{ coupons: Coupon[] }>("/api/coupons");
      return response.coupons;
    },
    async create(input: CouponInput): Promise<Coupon> {
      const response = await client.request<{ coupon: Coupon }>("/api/coupons", {
        method: "POST",
        body: input,
      });
      return response.coupon;
    },
    async update(couponId: string, input: CouponInput): Promise<Coupon> {
      const response = await client.request<{ coupon: Coupon }>(
        `/api/coupons/${encodeURIComponent(couponId)}`,
        { method: "PUT", body: input },
      );
      return response.coupon;
    },
    async remove(couponId: string): Promise<void> {
      await client.request<{ ok: true }>(`/api/coupons/${encodeURIComponent(couponId)}`, {
        method: "DELETE",
      });
    },
  };
}

export const couponsApi = createCouponsApi();
