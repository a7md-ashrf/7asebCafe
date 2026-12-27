import type { AppIconName } from "@/lib/icon-names";
import { cn } from "@/lib/utils";

interface AppIconProps {
  name: AppIconName;
  className?: string;
}

export function AppIcon({ name, className }: AppIconProps) {
  const maskStyle = {
    maskImage: `url(/icons/${name}.svg)`,
    WebkitMaskImage: `url(/icons/${name}.svg)`,
    maskRepeat: "no-repeat",
    WebkitMaskRepeat: "no-repeat",
    maskPosition: "center",
    WebkitMaskPosition: "center",
    maskSize: "contain",
    WebkitMaskSize: "contain",
  } as const;

  return (
    <span
      aria-hidden="true"
      className={cn("inline-block h-4 w-4 shrink-0 bg-current align-middle", className)}
      style={maskStyle}
    />
  );
}
