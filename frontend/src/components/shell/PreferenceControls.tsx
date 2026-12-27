"use client";

import { Languages, Moon, Sun } from "lucide-react";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { toggleLocale, toggleTheme, usePreferences } from "@/lib/preferences";
import { cn } from "@/lib/utils";

interface PreferenceControlsProps {
  onDark?: boolean;
}

export function PreferenceControls({ onDark = false }: PreferenceControlsProps) {
  const t = useTranslations("shell");
  const { theme } = usePreferences();
  const themeLabel = theme === "dark" ? t("switchToLight") : t("switchToDark");
  const darkClasses = onDark ? "text-white hover:bg-white/10 hover:text-white" : undefined;

  return (
    <div className="flex items-center gap-1">
      <Button
        variant="ghost"
        size="md"
        className={cn("px-3", darkClasses)}
        onClick={toggleLocale}
        aria-label={t("switchLanguage")}
        title={t("switchLanguage")}
      >
        <Languages className="h-4 w-4" aria-hidden="true" />
        <span dir="ltr">{t("languageShort")}</span>
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className={darkClasses}
        onClick={toggleTheme}
        aria-label={themeLabel}
        title={themeLabel}
      >
        {theme === "dark" ? (
          <Sun className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Moon className="h-4 w-4" aria-hidden="true" />
        )}
      </Button>
    </div>
  );
}
