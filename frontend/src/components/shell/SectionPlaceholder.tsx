"use client";

import { Construction } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "use-intl";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { findNavItem } from "@/lib/navigation";

interface SectionPlaceholderProps {
  pathname: string;
}

export function SectionPlaceholder({ pathname }: SectionPlaceholderProps) {
  const shell = useTranslations("shell");
  const sections = useTranslations("sections");
  const item = findNavItem(pathname);
  const slug = pathname.replace(/^\//, "");
  const phase = sections(`${slug}.phase`);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black tracking-tight text-ink">
            {item ? shell(item.labelKey) : shell("nav.overview")}
          </h2>
          <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted">
            {sections(`${slug}.description`)}
          </p>
        </div>
        <Badge variant="brand">{phase}</Badge>
      </div>

      <EmptyState
        icon={<Construction className="h-5 w-5" aria-hidden="true" />}
        title={sections("placeholder.badge")}
        description={sections("placeholder.body", { phase })}
        action={
          <Link href="/" className={buttonVariants({ variant: "secondary" })}>
            {shell("nav.overview")}
          </Link>
        }
      />
    </div>
  );
}
