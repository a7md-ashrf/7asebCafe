import "@fontsource-variable/cairo";
import "@fontsource-variable/noto-sans-arabic";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AppProviders } from "@/components/providers/AppProviders";
import { PREFERENCES_INIT_SCRIPT } from "@/lib/preferences-script";
import { APP_THEME_COLOR } from "@/lib/theme-palette";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "7aseb",
    template: "%s · 7aseb",
  },
  description: "7aseb — offline-first point of sale for cafés and restaurants.",
  icons: {
    icon: "/favicon.ico",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: APP_THEME_COLOR,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: PREFERENCES_INIT_SCRIPT }} />
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
