import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

export function Input({ className, invalid = false, ...props }: InputProps) {
  return (
    <input
      aria-invalid={invalid || undefined}
      className={cn(
        [
          "flex min-h-11 w-full rounded-xl border bg-surface px-3.5 text-sm text-ink shadow-sm transition-colors",
          "placeholder:text-muted/70 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
          "disabled:cursor-not-allowed disabled:bg-surface-2 disabled:opacity-70",
        ].join(" "),
        invalid
          ? "border-danger focus-visible:ring-danger/30"
          : "border-line hover:border-line-strong",
        className,
      )}
      {...props}
    />
  );
}
