"use client";

import Image from "next/image";
import { useTranslations } from "use-intl";
import { PreferenceControls } from "@/components/shell/PreferenceControls";
import { AppIcon } from "@/components/ui/app-icon";
import { Button } from "@/components/ui/button";
import { logoutCurrentUser, useAuth } from "@/lib/auth-store";

interface ServiceHeaderProps {
  serviceName: string;
}

export function ServiceHeader({ serviceName }: ServiceHeaderProps) {
  const shell = useTranslations("shell");
  const authT = useTranslations("auth");
  const auth = useAuth();
  const role = auth.user?.role;

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
      <div className="mx-auto flex w-full max-w-[1600px] items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft p-1.5">
            <Image
              src="/brand/7-logo.png"
              alt=""
              width={32}
              height={32}
              className="h-full w-full object-contain"
              priority
            />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-black text-ink">
              7aseb <span className="text-muted">·</span> {serviceName}
            </p>
            <p className="hidden truncate text-xs text-muted sm:block">{shell("tagline")}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {auth.user ? (
            <div className="hidden items-center gap-2 rounded-xl border border-line bg-surface-2/60 px-3 py-1.5 md:flex">
              <span className="text-sm font-bold text-ink">{auth.user.displayName}</span>
              {role ? <span className="text-xs text-muted">{authT(`roles.${role}`)}</span> : null}
            </div>
          ) : null}
          <PreferenceControls />
          <Button
            variant="secondary"
            size="sm"
            aria-label={authT("logout")}
            onClick={() => void logoutCurrentUser()}
          >
            <AppIcon name="log-out" />
            <span className="hidden sm:inline">{authT("logout")}</span>
          </Button>
        </div>
      </div>
    </header>
  );
}
