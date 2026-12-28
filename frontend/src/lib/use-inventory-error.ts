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
  rate_limited: "rateLimited",
  supplier_not_found: "supplierNotFound",
  supplier_name_taken: "supplierNameTaken",
  inventory_item_not_found: "itemNotFound",
  inventory_item_name_taken: "itemNameTaken",
  inventory_item_in_use: "itemInUse",
  insufficient_stock: "insufficientStock",
  product_not_found: "productNotFound",
};

export function useInventoryErrorMessage(): (problem: unknown) => string {
  const t = useTranslations("inventoryErrors");
  return useCallback(
    (problem: unknown): string => {
      if (!(problem instanceof ApiError)) return t("generic");
      if (problem.code === "validation_error") {
        const field = problem.issues[0]?.field ?? "";
        if (field === "supplierId") return t("supplierUnavailable");
        if (field === "items" || field.startsWith("items[")) return t("recipeItemUnavailable");
        return t("validation");
      }
      const key = ERROR_KEYS[problem.code];
      return key ? t(key) : t("generic");
    },
    [t],
  );
}
