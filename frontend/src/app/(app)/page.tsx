"use client";

import { Languages, LayoutDashboard, MoonStar, Shapes } from "lucide-react";
import { useTranslations } from "use-intl";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";

const FEATURE_CARDS = [
  { key: "themes", icon: MoonStar },
  { key: "languages", icon: Languages },
  { key: "components", icon: Shapes },
  { key: "shell", icon: LayoutDashboard },
] as const;

export default function OverviewPage() {
  const t = useTranslations("overview");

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
    </div>
  );
}
