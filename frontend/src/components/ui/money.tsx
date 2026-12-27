"use client";

import { useLocale } from "use-intl";
import { cn } from "@/lib/utils";

interface MoneyProps {
  amount: number;
  currency?: string;
  className?: string;
}

export function Money({ amount, currency = "EGP", className }: MoneyProps) {
  const locale = useLocale();
  const formatLocale = locale === "ar" ? "ar-EG-u-nu-latn" : "en-US";
  const formatted = new Intl.NumberFormat(formatLocale, {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);

  return (
    <span dir="ltr" className={cn("inline-flex items-baseline tabular-nums", className)}>
      {formatted}
    </span>
  );
}
