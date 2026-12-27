export const BASIS_POINTS_PER_UNIT = 10_000;

export function percentToBasisPoints(percent: number): number {
  if (typeof percent !== "number" || !Number.isFinite(percent) || percent < 0 || percent > 100) {
    throw new RangeError("Percent must be a finite number between 0 and 100");
  }

  const scaled = percent * 100;
  const rounded = Math.round(scaled);
  if (Math.abs(scaled - rounded) > 1e-6) {
    throw new RangeError("Percent can have at most two decimal places");
  }
  return rounded;
}

export function calculateBasisPoints(baseMinor: number, basisPoints: number): number {
  if (!Number.isInteger(baseMinor) || baseMinor < 0) {
    throw new RangeError("Base amount must be a non-negative integer");
  }
  if (!Number.isInteger(basisPoints) || basisPoints < 0 || basisPoints > BASIS_POINTS_PER_UNIT) {
    throw new RangeError("Basis points must be an integer between 0 and 10000");
  }

  return Math.round((baseMinor * basisPoints) / BASIS_POINTS_PER_UNIT);
}
