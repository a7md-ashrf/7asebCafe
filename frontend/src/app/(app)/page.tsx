"use client";

import { Languages, LayoutDashboard, MoonStar, Shapes } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "use-intl";
import { AppIcon } from "@/components/ui/app-icon";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { NAV_GROUPS, PLACEHOLDER_SLUGS } from "@/lib/navigation";

const FEATURE_CARDS = [
  { key: "themes", icon: MoonStar },
  { key: "languages", icon: Languages },
  { key: "components", icon: Shapes },
  { key: "shell", icon: LayoutDashboard },
] as const;

const UPCOMING_ITEMS = NAV_GROUPS.flatMap((group) => group.items)
  .filter((item) => item.href !== "/" && PLACEHOLDER_SLUGS.includes(item.href.slice(1)))
  .slice(0, 4);

export default function OverviewPage() {
  const t = useTranslations("overview");
  const shell = useTranslations("shell");
  const sections = useTranslations("sections");

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-950 via-brand-900 to-brand-700 p-6 text-white shadow-brand-card sm:p-8">
        <div
          className="pointer-events-none absolute -left-16 -top-20 h-56 w-56 rounded-full bg-brand-400/20 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative max-w-2xl">
          <Badge className="border border-white/15 bg-white/10 text-brand-100">{t("badge")}</Badge>
          <h2 className="mt-4 text-2xl font-black tracking-tight sm:text-3xl">{t("title")}</h2>
          <p className="mt-3 text-sm leading-7 text-brand-100 sm:text-base">{t("description")}</p>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {FEATURE_CARDS.map(({ key, icon: Icon }) => (
          <Card key={key}>
            <CardContent className="p-5">
              <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-ink">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 className="text-base font-extrabold text-ink">{t(`cards.${key}.title`)}</h3>
              <p className="mt-2 text-sm leading-6 text-muted">{t(`cards.${key}.body`)}</p>
            </CardContent>
          </Card>
        ))}
      </section>

      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-ink">{t("modulesTitle")}</h2>
          <p className="mt-1 text-sm text-muted">{t("modulesDescription")}</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {UPCOMING_ITEMS.map((item) => {
            const slug = item.href.slice(1);
            return (
              <Link
                key={item.href}
                href={item.href}
                className="group rounded-2xl border border-line bg-surface p-5 shadow-brand-card transition-colors hover:border-line-strong hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
              >
                <div className="flex items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-ink">
                    <AppIcon name={item.icon} className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-base font-extrabold text-ink">{shell(item.labelKey)}</h3>
                      <Badge variant="neutral">{sections(`${slug}.phase`)}</Badge>
                    </div>
                    <p className="mt-1.5 text-sm leading-6 text-muted">
                      {sections(`${slug}.description`)}
                    </p>
                    <p className="mt-3 text-xs font-semibold text-link">{t("openModule")}</p>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
