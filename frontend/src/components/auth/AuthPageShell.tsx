"use client";

import Image from "next/image";
import type { ReactNode } from "react";
import { useTranslations } from "use-intl";
import { AppInfoBadge } from "@/components/AppInfoBadge";
import { PreferenceControls } from "@/components/shell/PreferenceControls";

interface AuthPageShellProps {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
}

export function AuthPageShell({ eyebrow, title, description, children }: AuthPageShellProps) {
  const shell = useTranslations("shell");

  return (
    <main className="relative flex min-h-screen flex-col overflow-hidden bg-app-bg text-ink">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-gradient-to-b from-brand-950 via-brand-900 to-brand-700/0"
        aria-hidden="true"
      />
      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-5 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 p-1.5 ring-1 ring-white/15">
            <Image
              src="/brand/7-logo.png"
              alt=""
              width={40}
              height={40}
              className="h-full w-full rounded-lg object-contain"
              priority
            />
          </div>
          <div>
            <p className="text-base font-extrabold leading-tight text-white">7aseb</p>
            <p className="text-xs text-brand-200">{shell("tagline")}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <AppInfoBadge className="hidden sm:inline-flex" />
          <PreferenceControls onDark />
        </div>
      </header>

      <section className="relative z-10 flex flex-1 items-center justify-center px-4 pb-10 pt-3 sm:px-6">
        <div className="w-full max-w-2xl">
          <div className="rounded-3xl border border-line bg-surface p-5 shadow-brand-card sm:p-8">
            <div className="mb-6 text-center">
              <p className="text-xs font-bold tracking-[0.18em] text-link">{eyebrow}</p>
              <h1 className="mt-2 text-2xl font-black tracking-tight text-ink sm:text-3xl">
                {title}
              </h1>
              <p className="mx-auto mt-2 max-w-lg text-sm leading-7 text-muted">{description}</p>
            </div>
            {children}
          </div>
        </div>
      </section>
    </main>
  );
}
