import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeCouponCode,
  normalizePhone,
  parseApplyCouponInput,
  parseCouponInput,
  parseCustomerInput,
  parseCustomerListQuery,
  parseLoyaltyAdjustmentInput,
  parseUpdateCustomerInput,
} from "../shared/customers";
import { ValidationError } from "../shared/errors";

function issueFields(error: unknown): string[] {
  assert.ok(error instanceof ValidationError);
  return error.issues.map((issue) => issue.field);
}

test("customer parsers normalize contact fields and reject unknown or invalid values", () => {
  assert.equal(normalizePhone("+20 (100) 123-4567"), "+201001234567");
  assert.equal(normalizePhone("0100 123 4567"), "01001234567");
  assert.equal(normalizePhone("12"), null);
  assert.equal(normalizePhone("abc"), null);
  assert.equal(normalizeCouponCode("  save-10 "), "SAVE-10");
  assert.equal(normalizeCouponCode("x"), null);
  assert.equal(normalizeCouponCode("bad code"), null);

  assert.deepEqual(
    parseCustomerInput({
      name: "  Mona ",
      phone: "+20 (100) 123-4567",
      email: " mona@example.com ",
      notes: " Likes window seats ",
    }),
    {
      name: "Mona",
      phone: "+201001234567",
      email: "mona@example.com",
      notes: "Likes window seats",
      active: true,
    },
  );
  assert.deepEqual(
    parseCustomerInput({
      name: "Omar",
      phone: "01001234567",
      email: "",
      notes: "",
      active: false,
    }),
    { name: "Omar", phone: "01001234567", email: "", notes: "", active: false },
  );

  assert.throws(
    () =>
      parseCustomerInput({
        name: "",
        phone: "bad",
        email: "nope",
        notes: "x".repeat(501),
        active: "yes",
      }),
    (error: unknown) => {
      const fields = issueFields(error);
      for (const field of ["name", "phone", "email", "notes", "active"]) {
        assert.ok(fields.includes(field), field);
      }
      return true;
    },
  );
  assert.throws(
    () =>
      parseCustomerInput({
        name: "Mona",
        phone: "01001234567",
        loyaltyPoints: 50,
      }),
    (error: unknown) => issueFields(error).includes("loyaltyPoints"),
  );

  assert.deepEqual(parseUpdateCustomerInput({ active: false }), { active: false });
  assert.deepEqual(parseUpdateCustomerInput({ email: " a@b.co " }), { email: "a@b.co" });
  assert.throws(() => parseUpdateCustomerInput({}), ValidationError);
  assert.throws(
    () => parseUpdateCustomerInput({ phone: "x", extra: 1 }),
    (error: unknown) => {
      const fields = issueFields(error);
      assert.ok(fields.includes("phone"));
      assert.ok(fields.includes("extra"));
      return true;
    },
  );

  assert.deepEqual(parseCustomerListQuery({ search: " mona ", active: "true", other: "x" }), {
    search: "mona",
    active: true,
  });
  assert.deepEqual(parseCustomerListQuery({ active: "false" }), { active: false });
  assert.deepEqual(parseCustomerListQuery({}), {});
  assert.throws(
    () => parseCustomerListQuery({ active: "all" }),
    (error: unknown) => issueFields(error).includes("active"),
  );
  assert.throws(
    () => parseCustomerListQuery({ search: "x".repeat(101) }),
    (error: unknown) => issueFields(error).includes("search"),
  );
});

test("loyalty and coupon parsers enforce ranges, conditional adjustments, and strict keys", () => {
  assert.deepEqual(parseLoyaltyAdjustmentInput({ points: 50, reason: " Bonus " }), {
    points: 50,
    reason: "Bonus",
  });
  assert.deepEqual(parseLoyaltyAdjustmentInput({ points: -20, reason: "Redeem" }), {
    points: -20,
    reason: "Redeem",
  });
  for (const bad of [0, 1.5, -1_000_001, 1_000_001, "5"]) {
    assert.throws(
      () => parseLoyaltyAdjustmentInput({ points: bad, reason: "x" }),
      (error: unknown) => issueFields(error).includes("points"),
    );
  }
  assert.throws(
    () => parseLoyaltyAdjustmentInput({ points: 5, reason: " " }),
    (error: unknown) => issueFields(error).includes("reason"),
  );
  assert.throws(
    () => parseLoyaltyAdjustmentInput({ points: 5, reason: "x", balance: 10 }),
    (error: unknown) => issueFields(error).includes("balance"),
  );

  assert.deepEqual(
    parseCouponInput({
      code: " save10 ",
      adjustment: { type: "fixed", amountMinor: 1000 },
      minSubtotalMinor: 2500,
      maxUses: 3,
      active: true,
    }),
    {
      code: "SAVE10",
      adjustment: { type: "fixed", amountMinor: 1000 },
      minSubtotalMinor: 2500,
      maxUses: 3,
      active: true,
    },
  );
  assert.deepEqual(
    parseCouponInput({
      code: "VIP-20",
      adjustment: { type: "percent", basisPoints: 2000 },
    }),
    {
      code: "VIP-20",
      adjustment: { type: "percent", basisPoints: 2000 },
      minSubtotalMinor: 0,
      maxUses: null,
      active: true,
    },
  );

  for (const [payload, field] of [
    [{ code: "X", adjustment: { type: "fixed", amountMinor: 100 } }, "code"],
    [{ code: "SAVE", adjustment: { type: "fixed", amountMinor: 0 } }, "adjustment.amountMinor"],
    [
      { code: "SAVE", adjustment: { type: "percent", basisPoints: 10_001 } },
      "adjustment.basisPoints",
    ],
    [
      { code: "SAVE", adjustment: { type: "fixed", amountMinor: 100, basisPoints: 5 } },
      "adjustment.basisPoints",
    ],
    [
      { code: "SAVE", adjustment: { type: "fixed", amountMinor: 100 }, minSubtotalMinor: -1 },
      "minSubtotalMinor",
    ],
    [{ code: "SAVE", adjustment: { type: "fixed", amountMinor: 100 }, maxUses: 0 }, "maxUses"],
    [{ code: "SAVE", adjustment: { type: "fixed", amountMinor: 100 }, active: "yes" }, "active"],
    [{ code: "SAVE", adjustment: { type: "fixed", amountMinor: 100 }, uses: 1 }, "uses"],
  ] as const) {
    assert.throws(
      () => parseCouponInput(payload),
      (error: unknown) => issueFields(error).includes(field),
      field,
    );
  }

  assert.deepEqual(parseApplyCouponInput({ code: " save10 " }), { code: "SAVE10" });
  assert.throws(() => parseApplyCouponInput({ code: "" }), ValidationError);
  assert.throws(
    () => parseApplyCouponInput({ code: "SAVE10", customerId: "c1" }),
    (error: unknown) => issueFields(error).includes("customerId"),
  );
});
