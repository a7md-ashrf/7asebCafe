const MAX_MINOR = 1_000_000_000;

export function parseAmountToMinor(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) return null;
  const [wholePart, fractionPart = ""] = trimmed.split(".");
  const whole = Number(wholePart);
  const fraction = Number((fractionPart + "00").slice(0, 2));
  const minor = whole * 100 + fraction;
  if (!Number.isSafeInteger(minor) || minor > MAX_MINOR) return null;
  return minor;
}

export function minorToAmountInput(minor: number): string {
  const safe = Number.isFinite(minor) ? Math.max(0, Math.trunc(minor)) : 0;
  const whole = Math.floor(safe / 100);
  const fraction = safe % 100;
  return `${whole}.${String(fraction).padStart(2, "0")}`;
}

export function parsePercentToBasisPoints(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) return null;
  const [wholePart, fractionPart = ""] = trimmed.split(".");
  const value = Number(wholePart) * 100 + Number((fractionPart + "00").slice(0, 2));
  if (!Number.isInteger(value) || value < 0 || value > 10_000) return null;
  return value;
}

export function basisPointsToPercentInput(basisPoints: number): string {
  const safe = Number.isFinite(basisPoints) ? Math.min(10_000, Math.max(0, basisPoints)) : 0;
  return (safe / 100).toFixed(2).replace(/\.?0+$/, "") || "0";
}

export function formatDateTime(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const formatLocale = locale === "ar" ? "ar-EG-u-nu-latn" : "en-US";
  return new Intl.DateTimeFormat(formatLocale, {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}
