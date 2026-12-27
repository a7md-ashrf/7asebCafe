"use client";

import { Tabs as TabsPrimitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const Tabs = TabsPrimitive.Root;

export function TabsList({ className, ...props }: ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn(
        "inline-flex min-h-11 items-center gap-1 rounded-xl border border-line bg-surface-2 p-1",
        className,
      )}
      {...props}
    />
  );
}

export function TabsTrigger({ className, ...props }: ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        [
          "inline-flex min-h-9 items-center justify-center rounded-lg px-3.5 text-sm font-semibold text-muted transition-colors",
          "hover:text-ink focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
          "data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-sm",
          "disabled:pointer-events-none disabled:opacity-50",
        ].join(" "),
        className,
      )}
      {...props}
    />
  );
}

export function TabsContent({ className, ...props }: ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      className={cn("mt-4 focus-visible:outline-none", className)}
      {...props}
    />
  );
}
