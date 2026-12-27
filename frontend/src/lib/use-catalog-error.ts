"use client";

import { useCallback } from "react";
import { useTranslations } from "use-intl";
import { ApiError } from "./api-client";

export function useCatalogErrorMessage(): (problem: unknown) => string {
  const authT = useTranslations("auth");
  const t = useTranslations("catalogPage");

  return useCallback(
    (problem: unknown): string => {
      if (!(problem instanceof ApiError)) return authT("errors.generic");

      switch (problem.code) {
        case "category_name_taken":
          return t("errors.categoryNameTaken");
        case "addon_group_name_taken":
          return t("errors.addonGroupNameTaken");
        case "validation_error":
          return authT("errors.validation");
        case "forbidden":
          return authT("errors.forbidden");
        case "network_error":
          return authT("errors.network");
        case "rate_limited":
          return authT("errors.rateLimited");
        case "product_not_found":
        case "category_not_found":
        case "addon_group_not_found":
        case "addon_not_found":
        case "variant_not_found":
          return t("errors.notFound");
        default:
          return authT("errors.generic");
      }
    },
    [authT, t],
  );
}
