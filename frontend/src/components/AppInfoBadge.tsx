"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

interface AppInfo {
  name: string;
  version: string;
  platform: string;
}

interface AppInfoBadgeProps {
  className?: string;
}

export function AppInfoBadge({ className }: AppInfoBadgeProps) {
  const [info, setInfo] = useState<AppInfo | null>(null);

  useEffect(() => {
    const bridge = window.sevenaseb;
    if (!bridge) return;

    let active = true;

    bridge
      .getAppInfo()
      .then((nextInfo) => {
        if (active) setInfo(nextInfo);
      })
      .catch(() => {
        // The bridge is optional in a plain browser preview.
      });

    return () => {
      active = false;
    };
  }, []);

  const label = info ? `${info.name} v${info.version} · ${info.platform}` : "7aseb POS";

  return (
    <div
      className={cn(
        "inline-flex min-h-9 items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-muted shadow-brand-card",
        className,
      )}
    >
      <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" />
      <span dir="ltr">{label}</span>
    </div>
  );
}
