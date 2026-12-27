"use client";

import Image from "next/image";
import { useTranslations } from "use-intl";

export function AuthLoading() {
  const t = useTranslations("auth");

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-app-bg px-6 text-center text-ink">
      <div className="flex h-20 w-20 items-center justify-center rounded-3xl border border-line bg-surface p-2 shadow-brand-card">
        <Image
          src="/brand/7aseb-loader.png"
          alt=""
          width={72}
          height={72}
          className="h-full w-full object-contain"
          priority
        />
      </div>
      <p className="text-sm font-semibold text-muted">{t("checkingSession")}</p>
    </div>
  );
}
