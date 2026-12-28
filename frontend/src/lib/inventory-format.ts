const MAX_QUANTITY_MILLI = 1_000_000_000;

export function parseQuantityToMilli(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+(?:\.\d{1,3})?$/.test(trimmed)) return null;
  const [wholePart, fractionPart = ""] = trimmed.split(".");
  const whole = Number(wholePart);
  const fraction = Number((fractionPart + "000").slice(0, 3));
  const milli = whole * 1000 + fraction;
  if (!Number.isSafeInteger(milli) || milli > MAX_QUANTITY_MILLI) return null;
  return milli;
}

export function parseSignedQuantityToMilli(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^-?\d+(?:\.\d{1,3})?$/.test(trimmed)) return null;
  const negative = trimmed.startsWith("-");
  const magnitude = parseQuantityToMilli(negative ? trimmed.slice(1) : trimmed);
  if (magnitude === null) return null;
  return negative ? -magnitude : magnitude;
}

export function formatQuantityMilli(milli: number): string {
  if (!Number.isFinite(milli)) return "0";
  const safe = Math.trunc(milli);
  const sign = safe < 0 ? "-" : "";
  const absolute = Math.abs(safe);
  const whole = Math.floor(absolute / 1000);
  const fraction = String(absolute % 1000)
    .padStart(3, "0")
    .replace(/0+$/, "");
  return fraction ? `${sign}${whole}.${fraction}` : `${sign}${whole}`;
}

export function formatSignedQuantityMilli(milli: number): string {
  return milli > 0 ? `+${formatQuantityMilli(milli)}` : formatQuantityMilli(milli);
}
