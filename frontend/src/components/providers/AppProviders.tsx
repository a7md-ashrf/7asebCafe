"use client";

import { Direction } from "radix-ui";
import type { ReactNode } from "react";
import { IntlProvider } from "use-intl";
import { ToastProvider } from "@/components/ui/toaster";
import { MESSAGES } from "@/lib/messages";
import { usePreferences } from "@/lib/preferences";

export function AppProviders({ children }: { children: ReactNode }) {
  const { locale } = usePreferences();
  const dir = locale === "ar" ? "rtl" : "ltr";

  return (
    <IntlProvider locale={locale} messages={MESSAGES[locale]} timeZone="UTC">
      <Direction.DirectionProvider dir={dir}>
        {children}
        <ToastProvider />
      </Direction.DirectionProvider>
    </IntlProvider>
  );
}
