"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "use-intl";
import { AppIcon } from "@/components/ui/app-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { logoutCurrentUser, useAuth } from "@/lib/auth-store";
import { NAV_GROUPS } from "@/lib/navigation";
import { cn, isPathActive } from "@/lib/utils";

interface SidebarContentProps {
  pathname: string;
  onNavigate?: () => void;
}

export function SidebarContent({ pathname, onNavigate }: SidebarContentProps) {
  const t = useTranslations("shell");
  const authT = useTranslations("auth");
  const router = useRouter();
  const auth = useAuth();

  async function handleLogout(): Promise<void> {
    await logoutCurrentUser();
    onNavigate?.();
    router.replace("/login");
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-3 px-5 pb-4 pe-12 pt-5">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft p-1.5">
          <Image
            src="/brand/7-logo.png"
            alt=""
            width={44}
            height={44}
            className="h-full w-full rounded-lg object-contain"
            priority
          />
        </div>
        <div className="min-w-0">
          <p className="text-lg font-extrabold leading-tight text-ink">7aseb</p>
          <p className="truncate text-xs text-muted">{t("tagline")}</p>
        </div>
      </div>

      <nav aria-label={t("navigationLabel")} className="flex-1 space-y-5 overflow-y-auto px-3 pb-4">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter(
            (item) => !item.permission || auth.permissions.includes(item.permission),
          );
          if (visibleItems.length === 0) return null;

          return (
            <div key={group.labelKey}>
              <p className="px-3 pb-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">
                {t(group.labelKey)}
              </p>
              <div className="space-y-1">
                {visibleItems.map((item) => {
                  const active = isPathActive(pathname, item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition-colors",
                        "focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                        active
                          ? "bg-accent-soft text-accent-soft-ink"
                          : "text-muted hover:bg-surface-hover hover:text-ink",
                      )}
                    >
                      <AppIcon name={item.icon} className="h-4 w-4" />
                      <span>{t(item.labelKey)}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="space-y-3 border-t border-line p-4">
        {auth.user ? (
          <div className="rounded-xl border border-line bg-surface-2/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-ink">{auth.user.displayName}</p>
                <Badge variant="brand" className="mt-1.5">
                  {authT(`roles.${auth.user.role}`)}
                </Badge>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => void handleLogout()}
                aria-label={authT("logout")}
                title={authT("logout")}
              >
                <AppIcon name="log-out" />
              </Button>
            </div>
          </div>
        ) : null}
        <div className="flex items-center gap-2 rounded-xl border border-line bg-surface-2/60 px-3 py-2.5 text-xs font-semibold text-muted">
          <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" />
          <span>{t("offlineReady")}</span>
        </div>
      </div>
    </div>
  );
}
