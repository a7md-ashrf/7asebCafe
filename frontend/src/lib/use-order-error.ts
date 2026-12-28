"use client";

import { useCallback } from "react";
import { useTranslations } from "use-intl";
import { ApiError } from "./api-client";

const ERROR_KEYS: Record<string, string> = {
  validation_error: "validation",
  forbidden: "forbidden",
  unauthenticated: "forbidden",
  invalid_session: "forbidden",
  network_error: "network",
  request_aborted: "network",
  order_not_found: "orderNotFound",
  order_item_not_found: "itemNotFound",
  order_not_editable: "orderNotEditable",
  invalid_order_state: "invalidState",
  order_has_payments: "orderHasPayments",
  order_not_payable: "orderNotPayable",
  order_has_no_balance: "orderHasNoBalance",
  order_has_balance: "orderHasBalance",
  payment_exceeds_balance: "paymentExceedsBalance",
  order_empty: "orderEmpty",
  order_not_refundable: "orderNotRefundable",
  refund_exceeds_paid: "refundExceedsPaid",
  payment_method_not_found: "paymentMethodNotFound",
  payment_method_name_taken: "paymentMethodNameTaken",
  floor_not_found: "floorNotFound",
  floor_name_taken: "floorNameTaken",
  floor_has_active_orders: "floorHasActiveOrders",
  table_not_found: "tableNotFound",
  table_name_taken: "tableNameTaken",
  table_has_active_orders: "tableHasActiveOrders",
  table_occupied: "tableOccupied",
  order_not_in_kitchen: "orderNotInKitchen",
  customer_not_found: "customerNotFound",
  customer_phone_taken: "customerPhoneTaken",
  customer_has_orders: "customerHasOrders",
  insufficient_loyalty_points: "insufficientLoyaltyPoints",
  coupon_not_found: "couponNotFound",
  coupon_code_taken: "couponCodeTaken",
  coupon_unavailable: "couponUnavailable",
  coupon_already_applied: "couponAlreadyApplied",
  coupon_min_subtotal: "couponMinSubtotal",
  coupon_usage_limit: "couponUsageLimit",
  coupon_applied: "couponApplied",
  no_coupon_applied: "noCouponApplied",
  rate_limited: "rateLimited",
};

export function useOrderErrorMessage(): (problem: unknown) => string {
  const t = useTranslations("orderErrors");
  return useCallback(
    (problem: unknown): string => {
      if (!(problem instanceof ApiError)) return t("generic");
      if (problem.code === "validation_error") {
        const field = problem.issues[0]?.field ?? "";
        if (field === "methodId") return t("paymentMethodUnavailable");
        return t("validation");
      }
      const key = ERROR_KEYS[problem.code];
      return key ? t(key) : t("generic");
    },
    [t],
  );
}
