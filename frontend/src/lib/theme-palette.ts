export const APP_THEME_COLOR = "#040e4c";

export interface PaletteSwatch {
  token: string;
  className: string;
  hex?: string;
}

export const BRAND_PALETTE: readonly PaletteSwatch[] = [
  { token: "brand-950", className: "bg-brand-950", hex: "#010a3d" },
  { token: "brand-900", className: "bg-brand-900", hex: "#040e4c" },
  { token: "brand-800", className: "bg-brand-800", hex: "#0d1962" },
  { token: "brand-700", className: "bg-brand-700", hex: "#223088" },
  { token: "brand-600", className: "bg-brand-600", hex: "#4c5ac8" },
  { token: "brand-500", className: "bg-brand-500", hex: "#7d8bf8" },
  { token: "brand-400", className: "bg-brand-400", hex: "#95a2fa" },
  { token: "brand-300", className: "bg-brand-300", hex: "#b5bffa" },
  { token: "brand-200", className: "bg-brand-200", hex: "#c9d1fb" },
  { token: "brand-100", className: "bg-brand-100", hex: "#e8ecfc" },
];

export const SEMANTIC_PALETTE: readonly PaletteSwatch[] = [
  { token: "app-bg", className: "bg-app-bg" },
  { token: "surface", className: "bg-surface" },
  { token: "surface-2", className: "bg-surface-2" },
  { token: "surface-hover", className: "bg-surface-hover" },
  { token: "accent", className: "bg-accent" },
  { token: "accent-soft", className: "bg-accent-soft" },
  { token: "ink", className: "bg-ink" },
  { token: "muted", className: "bg-muted" },
  { token: "line", className: "bg-line" },
  { token: "success", className: "bg-success" },
  { token: "warning", className: "bg-warning" },
  { token: "danger", className: "bg-danger" },
];
