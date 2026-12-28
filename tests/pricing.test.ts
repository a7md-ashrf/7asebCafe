import assert from "node:assert/strict";
import test from "node:test";
import { calculateBasisPoints, percentToBasisPoints } from "../shared/money";
import { priceOrder, PricingError, type PricingInput } from "../shared/pricing";

test("percentage helpers convert two-decimal percents and round half-up", () => {
  assert.equal(percentToBasisPoints(0), 0);
  assert.equal(percentToBasisPoints(14), 1400);
  assert.equal(percentToBasisPoints(14.25), 1425);
  assert.equal(percentToBasisPoints(100), 10_000);

  for (const value of [-1, 100.01, 1.234, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(() => percentToBasisPoints(value), RangeError);
  }

  assert.equal(calculateBasisPoints(1000, 1000), 100);
  assert.equal(calculateBasisPoints(999, 1250), 125);
  assert.equal(calculateBasisPoints(1, 5000), 1);
  assert.equal(calculateBasisPoints(0, 5000), 0);
  assert.throws(() => calculateBasisPoints(-1, 100), RangeError);
  assert.throws(() => calculateBasisPoints(100, 10_001), RangeError);
  assert.throws(() => calculateBasisPoints(100.5, 100), RangeError);
});

test("priceOrder computes line bases, add-on totals, subtotal, and empty orders", () => {
  const empty = priceOrder({ lines: [], tax: { enabled: false, rateBasisPoints: 0 } });
  assert.deepEqual(empty, {
    lines: [],
    subtotalMinor: 0,
    discountMinor: 0,
    discountedSubtotalMinor: 0,
    charges: [],
    chargesTotalMinor: 0,
    taxableChargesMinor: 0,
    taxRateBasisPoints: 0,
    taxMinor: 0,
    totalMinor: 0,
  });

  const input: PricingInput = {
    lines: [
      {
        id: "line-1",
        unitPriceMinor: 1000,
        quantity: 2,
        addons: [{ id: "addon-1", priceMinor: 250, quantity: 2 }],
      },
      { id: "line-2", unitPriceMinor: 500, quantity: 1 },
    ],
    tax: { enabled: false, rateBasisPoints: 1400 },
  };
  const result = priceOrder(input);

  assert.deepEqual(
    result.lines.map((line) => ({
      id: line.id,
      baseMinor: line.baseMinor,
      addonsMinor: line.addonsMinor,
      subtotalMinor: line.subtotalMinor,
    })),
    [
      { id: "line-1", baseMinor: 2000, addonsMinor: 1000, subtotalMinor: 3000 },
      { id: "line-2", baseMinor: 500, addonsMinor: 0, subtotalMinor: 500 },
    ],
  );
  assert.equal(result.subtotalMinor, 3500);
  assert.equal(result.discountMinor, 0);
  assert.equal(result.discountedSubtotalMinor, 3500);
  assert.equal(result.taxMinor, 0);
  assert.equal(result.taxRateBasisPoints, 0);
  assert.equal(result.totalMinor, 3500);
});

test("priceOrder applies percent and fixed discounts and caps fixed discounts at subtotal", () => {
  const baseLines = [{ unitPriceMinor: 3500, quantity: 1 }];

  const percent = priceOrder({
    lines: baseLines,
    discount: { type: "percent", basisPoints: 1000 },
    tax: { enabled: false, rateBasisPoints: 0 },
  });
  assert.equal(percent.discountMinor, 350);
  assert.equal(percent.discountedSubtotalMinor, 3150);
  assert.equal(percent.totalMinor, 3150);

  const fixed = priceOrder({
    lines: baseLines,
    discount: { type: "fixed", amountMinor: 500 },
    tax: { enabled: false, rateBasisPoints: 0 },
  });
  assert.equal(fixed.discountMinor, 500);
  assert.equal(fixed.totalMinor, 3000);

  const capped = priceOrder({
    lines: baseLines,
    discount: { type: "fixed", amountMinor: 10_000 },
    tax: { enabled: false, rateBasisPoints: 0 },
  });
  assert.equal(capped.discountMinor, 3500);
  assert.equal(capped.discountedSubtotalMinor, 0);
  assert.equal(capped.totalMinor, 0);
});

test("priceOrder applies taxable/non-taxable charges, tax, and rounding", () => {
  const result = priceOrder({
    lines: [{ id: "line-1", unitPriceMinor: 5000, quantity: 2 }],
    discount: { type: "fixed", amountMinor: 1000 },
    charges: [
      {
        id: "service",
        name: "Service",
        adjustment: { type: "fixed", amountMinor: 500 },
        taxable: true,
      },
      {
        id: "delivery",
        name: "Delivery",
        adjustment: { type: "fixed", amountMinor: 300 },
        taxable: false,
      },
      {
        id: "fee",
        name: "Fee",
        adjustment: { type: "percent", basisPoints: 350 },
        taxable: true,
      },
    ],
    tax: { enabled: true, rateBasisPoints: 1400 },
  });

  assert.equal(result.subtotalMinor, 10_000);
  assert.equal(result.discountMinor, 1000);
  assert.equal(result.discountedSubtotalMinor, 9000);
  assert.deepEqual(
    result.charges.map((charge) => [charge.id, charge.amountMinor, charge.taxable]),
    [
      ["service", 500, true],
      ["delivery", 300, false],
      ["fee", 315, true],
    ],
  );
  assert.equal(result.chargesTotalMinor, 1115);
  assert.equal(result.taxableChargesMinor, 815);
  assert.equal(result.taxRateBasisPoints, 1400);
  assert.equal(result.taxMinor, 1374);
  assert.equal(result.totalMinor, 11_489);

  const percentDiscountWithRounding = priceOrder({
    lines: [{ unitPriceMinor: 999, quantity: 1 }],
    discount: { type: "percent", basisPoints: 1250 },
    tax: { enabled: true, rateBasisPoints: 1400 },
  });
  assert.equal(percentDiscountWithRounding.discountMinor, 125);
  assert.equal(percentDiscountWithRounding.discountedSubtotalMinor, 874);
  assert.equal(percentDiscountWithRounding.taxMinor, 122);
  assert.equal(percentDiscountWithRounding.totalMinor, 996);
});

test("priceOrder rejects invalid quantities, prices, adjustments, and tax rates", () => {
  const validTax = { enabled: true, rateBasisPoints: 1400 };

  for (const input of [
    { lines: [{ unitPriceMinor: -1, quantity: 1 }], tax: validTax },
    { lines: [{ unitPriceMinor: 1.5, quantity: 1 }], tax: validTax },
    { lines: [{ unitPriceMinor: 100, quantity: 0 }], tax: validTax },
    { lines: [{ unitPriceMinor: 100, quantity: 1.5 }], tax: validTax },
    {
      lines: [{ unitPriceMinor: 100, quantity: 1, addons: [{ priceMinor: 50, quantity: 0 }] }],
      tax: validTax,
    },
    {
      lines: [{ unitPriceMinor: 100, quantity: 1 }],
      discount: { type: "percent", basisPoints: 10_001 },
      tax: validTax,
    },
    {
      lines: [{ unitPriceMinor: 100, quantity: 1 }],
      discount: { type: "fixed", amountMinor: -1 },
      tax: validTax,
    },
    {
      lines: [{ unitPriceMinor: 100, quantity: 1 }],
      charges: [
        {
          name: "Bad",
          adjustment: { type: "fixed", amountMinor: 1.5 },
          taxable: true,
        },
      ],
      tax: validTax,
    },
    { lines: [], tax: { enabled: true, rateBasisPoints: 10_001 } },
  ] as PricingInput[]) {
    assert.throws(() => priceOrder(input), PricingError);
  }
});
