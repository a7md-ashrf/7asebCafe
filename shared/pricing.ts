import { calculateBasisPoints } from "./money";

export class PricingError extends Error {
  readonly code = "pricing_error" as const;

  constructor(message: string) {
    super(message);
    this.name = "PricingError";
  }
}

export type Adjustment =
  | { type: "fixed"; amountMinor: number }
  | { type: "percent"; basisPoints: number };

export interface PricingAddonInput {
  id?: string;
  priceMinor: number;
  quantity: number;
}

export interface PricingLineInput {
  id?: string;
  unitPriceMinor: number;
  quantity: number;
  addons?: readonly PricingAddonInput[];
}

export interface PricingChargeInput {
  id?: string;
  name: string;
  adjustment: Adjustment;
  taxable: boolean;
}

export interface PricingInput {
  lines: readonly PricingLineInput[];
  discount?: Adjustment | null;
  charges?: readonly PricingChargeInput[];
  tax: {
    enabled: boolean;
    rateBasisPoints: number;
  };
}

export interface PricedLine {
  id?: string;
  unitPriceMinor: number;
  quantity: number;
  baseMinor: number;
  addonsMinor: number;
  subtotalMinor: number;
}

export interface PricedCharge {
  id?: string;
  name: string;
  adjustment: Adjustment;
  amountMinor: number;
  taxable: boolean;
}

export interface PricingResult {
  lines: PricedLine[];
  subtotalMinor: number;
  discountMinor: number;
  discountedSubtotalMinor: number;
  charges: PricedCharge[];
  chargesTotalMinor: number;
  taxableChargesMinor: number;
  taxRateBasisPoints: number;
  taxMinor: number;
  totalMinor: number;
}

function assertNonNegativeInteger(value: number, label: string, maximum = 1_000_000_000): void {
  if (!Number.isInteger(value) || value < 0 || value > maximum) {
    throw new PricingError(`${label} must be an integer between 0 and ${maximum}`);
  }
}

function assertPositiveInteger(value: number, label: string, maximum = 999): void {
  if (!Number.isInteger(value) || value < 1 || value > maximum) {
    throw new PricingError(`${label} must be an integer between 1 and ${maximum}`);
  }
}

function assertSafeTotal(value: number, label: string): void {
  if (!Number.isSafeInteger(value)) throw new PricingError(`${label} exceeds safe integer range`);
}

function adjustmentAmount(baseMinor: number, adjustment: Adjustment): number {
  if (adjustment.type === "fixed") {
    assertNonNegativeInteger(adjustment.amountMinor, "Fixed adjustment");
    return adjustment.amountMinor;
  }
  if (adjustment.type === "percent") {
    assertNonNegativeInteger(adjustment.basisPoints, "Percent adjustment", 10_000);
    return calculateBasisPoints(baseMinor, adjustment.basisPoints);
  }
  throw new PricingError("Unknown adjustment type");
}

export function priceOrder(input: PricingInput): PricingResult {
  const pricedLines: PricedLine[] = [];
  let subtotalMinor = 0;

  for (const line of input.lines) {
    assertNonNegativeInteger(line.unitPriceMinor, "Unit price");
    assertPositiveInteger(line.quantity, "Line quantity");

    const baseMinor = line.unitPriceMinor * line.quantity;
    let addonUnitTotal = 0;
    for (const addon of line.addons ?? []) {
      assertNonNegativeInteger(addon.priceMinor, "Add-on price");
      assertPositiveInteger(addon.quantity, "Add-on quantity");
      addonUnitTotal += addon.priceMinor * addon.quantity;
    }
    const addonsMinor = addonUnitTotal * line.quantity;
    const lineSubtotalMinor = baseMinor + addonsMinor;
    assertSafeTotal(lineSubtotalMinor, "Line subtotal");
    subtotalMinor += lineSubtotalMinor;
    assertSafeTotal(subtotalMinor, "Subtotal");

    pricedLines.push({
      ...(line.id !== undefined ? { id: line.id } : {}),
      unitPriceMinor: line.unitPriceMinor,
      quantity: line.quantity,
      baseMinor,
      addonsMinor,
      subtotalMinor: lineSubtotalMinor,
    });
  }

  let discountMinor = 0;
  if (input.discount) {
    discountMinor = Math.min(adjustmentAmount(subtotalMinor, input.discount), subtotalMinor);
  }
  const discountedSubtotalMinor = subtotalMinor - discountMinor;

  const pricedCharges: PricedCharge[] = [];
  let chargesTotalMinor = 0;
  let taxableChargesMinor = 0;

  for (const charge of input.charges ?? []) {
    const amountMinor = adjustmentAmount(discountedSubtotalMinor, charge.adjustment);
    chargesTotalMinor += amountMinor;
    if (charge.taxable) taxableChargesMinor += amountMinor;
    assertSafeTotal(chargesTotalMinor, "Charges total");

    pricedCharges.push({
      ...(charge.id !== undefined ? { id: charge.id } : {}),
      name: charge.name,
      adjustment: charge.adjustment,
      amountMinor,
      taxable: charge.taxable,
    });
  }

  assertNonNegativeInteger(input.tax.rateBasisPoints, "Tax rate", 10_000);
  const taxRateBasisPoints = input.tax.enabled ? input.tax.rateBasisPoints : 0;
  const taxBasisMinor = discountedSubtotalMinor + taxableChargesMinor;
  const taxMinor = input.tax.enabled ? calculateBasisPoints(taxBasisMinor, taxRateBasisPoints) : 0;
  const totalMinor = discountedSubtotalMinor + chargesTotalMinor + taxMinor;
  assertSafeTotal(totalMinor, "Order total");

  return {
    lines: pricedLines,
    subtotalMinor,
    discountMinor,
    discountedSubtotalMinor,
    charges: pricedCharges,
    chargesTotalMinor,
    taxableChargesMinor,
    taxRateBasisPoints,
    taxMinor,
    totalMinor,
  };
}
