"use client";

import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useTranslations } from "use-intl";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { findNavItem } from "@/lib/navigation";
import { normalizePathname } from "@/lib/utils";
import { SidebarContent } from "./SidebarContent";
import { TopBar } from "./TopBar";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = normalizePathname(usePathname() ?? "/");
  const [menuOpen, setMenuOpen] = useState(false);
  const t = useTranslations("shell");
  const activeItem = findNavItem(pathname);
  const title = activeItem ? t(activeItem.labelKey) : t("nav.overview");

  return (
    <div className="min-h-screen bg-app-bg text-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-[100] focus:rounded-xl focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-ink focus:shadow-brand-card"
      >
        {t("skipToContent")}
      </a>

      <aside className="fixed inset-y-0 start-0 z-30 hidden w-72 flex-col border-e border-line bg-surface lg:flex">
        <SidebarContent pathname={pathname} />
      </aside>

      <div className="flex min-h-screen flex-col lg:ms-72">
        <TopBar title={title} onOpenMenu={() => setMenuOpen(true)} />
        <main id="main-content" className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto w-full max-w-7xl">{children}</div>
        </main>
      </div>

      <Drawer open={menuOpen} onOpenChange={setMenuOpen}>
        <DrawerContent
          side="start"
          closeLabel={t("closeMenu")}
          className="w-[min(88vw,20rem)] gap-0 p-0"
        >
          <DrawerTitle className="sr-only">{t("navigationLabel")}</DrawerTitle>
          <DrawerDescription className="sr-only">{t("tagline")}</DrawerDescription>
          <SidebarContent pathname={pathname} onNavigate={() => setMenuOpen(false)} />
        </DrawerContent>
      </Drawer>
    </div>
  );
}
