"use client";

import { Menu } from "lucide-react";
import { useTranslations } from "use-intl";
import { AppInfoBadge } from "@/components/AppInfoBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PreferenceControls } from "./PreferenceControls";

interface TopBarProps {
  title: string;
  onOpenMenu: () => void;
}

export function TopBar({ title, onOpenMenu }: TopBarProps) {
  const t = useTranslations("shell");

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-app-bg/85 px-4 backdrop-blur sm:px-6 lg:px-8">
      <Button
        variant="ghost"
        size="icon"
        className="lg:hidden"
        onClick={onOpenMenu}
        aria-label={t("openMenu")}
      >
        <Menu className="h-5 w-5" aria-hidden="true" />
      </Button>
      <h1 className="min-w-0 truncate text-base font-extrabold text-ink sm:text-lg">{title}</h1>
      <Badge variant="brand" className="hidden md:inline-flex">
        {t("phaseBadge")}
      </Badge>
      <div className="ms-auto flex items-center gap-2">
        <AppInfoBadge className="hidden xl:inline-flex" />
        <PreferenceControls />
      </div>
    </header>
  );
}
