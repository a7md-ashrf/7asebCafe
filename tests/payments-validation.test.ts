import assert from "node:assert/strict";
import test from "node:test";
import { ValidationError } from "../shared/errors";
import {
  derivePaymentStatus,
  parseCreatePaymentInput,
  parseCreateRefundInput,
  parsePaymentMethodInput,
  parseUpdatePaymentMethodInput,
} from "../shared/payments";

function issueFields(error: unknown): string[] {
  assert.ok(error instanceof ValidationError);
  return error.issues.map((issue) => issue.field);
}

test("derivePaymentStatus separates unpaid, partial, paid, and refund states", () => {
  assert.equal(
    derivePaymentStatus({ orderStatus: "open", amountPaidMinor: 0, amountRefundedMinor: 0 }),
    "unpaid",
  );
  assert.equal(
    derivePaymentStatus({ orderStatus: "held", amountPaidMinor: 0, amountRefundedMinor: 0 }),
    "unpaid",
  );
  assert.equal(
    derivePaymentStatus({ orderStatus: "open", amountPaidMinor: 300, amountRefundedMinor: 0 }),
    "partial",
  );
  assert.equal(
    derivePaymentStatus({
      orderStatus: "completed",
      amountPaidMinor: 1000,
      amountRefundedMinor: 0,
    }),
    "paid",
  );
  assert.equal(
    derivePaymentStatus({ orderStatus: "completed", amountPaidMinor: 0, amountRefundedMinor: 0 }),
    "paid",
  );
  assert.equal(
    derivePaymentStatus({
      orderStatus: "completed",
      amountPaidMinor: 1000,
      amountRefundedMinor: 400,
    }),
    "partially_refunded",
  );
  assert.equal(
    derivePaymentStatus({
      orderStatus: "completed",
      amountPaidMinor: 1000,
      amountRefundedMinor: 1000,
    }),
    "refunded",
  );
  assert.equal(
    derivePaymentStatus({ orderStatus: "open", amountPaidMinor: 300, amountRefundedMinor: 300 }),
    "refunded",
  );
});

test("payment method parsers normalize input and reject unknown fields", () => {
  assert.deepEqual(parsePaymentMethodInput({ name: "  Wallet ", kind: "custom" }), {
    name: "Wallet",
    kind: "custom",
    active: true,
    sortOrder: 0,
  });
  assert.deepEqual(
    parsePaymentMethodInput({ name: "Cash", kind: "cash", active: false, sortOrder: 3 }),
    { name: "Cash", kind: "cash", active: false, sortOrder: 3 },
  );

  assert.throws(
    () => parsePaymentMethodInput({ name: "", kind: "cash" }),
    (error: unknown) => issueFields(error).includes("name"),
  );
  assert.throws(
    () => parsePaymentMethodInput({ name: "Cash", kind: "crypto" }),
    (error: unknown) => issueFields(error).includes("kind"),
  );
  assert.throws(
    () => parsePaymentMethodInput({ name: "Cash", kind: "cash", sortOrder: -1 }),
    (error: unknown) => issueFields(error).includes("sortOrder"),
  );
  assert.throws(
    () => parsePaymentMethodInput({ name: "Cash", kind: "cash", active: "yes" }),
    (error: unknown) => issueFields(error).includes("active"),
  );
  assert.throws(
    () => parsePaymentMethodInput({ name: "Cash", kind: "cash", id: "x" }),
    (error: unknown) => issueFields(error).includes("id"),
  );
  assert.throws(() => parsePaymentMethodInput(null), ValidationError);

  assert.deepEqual(parseUpdatePaymentMethodInput({ active: false }), { active: false });
  assert.deepEqual(parseUpdatePaymentMethodInput({ name: " Card ", sortOrder: 2 }), {
    name: "Card",
    sortOrder: 2,
  });
  assert.throws(() => parseUpdatePaymentMethodInput({}), ValidationError);
  assert.throws(
    () => parseUpdatePaymentMethodInput({ kind: "other", total: 1 }),
    (error: unknown) => {
      const fields = issueFields(error);
      assert.ok(fields.includes("kind"));
      assert.ok(fields.includes("total"));
      return true;
    },
  );
});

test("payment input parser accepts amount or cash tender and rejects tampering fields", () => {
  assert.deepEqual(parseCreatePaymentInput({ methodId: " m1 ", amountMinor: 500 }), {
    methodId: "m1",
    amountMinor: 500,
    reference: "",
  });
  assert.deepEqual(
    parseCreatePaymentInput({
      methodId: "m1",
      amountMinor: 500,
      tenderedMinor: 1000,
      reference: "  AUTH-1 ",
    }),
    { methodId: "m1", amountMinor: 500, tenderedMinor: 1000, reference: "AUTH-1" },
  );
  assert.deepEqual(parseCreatePaymentInput({ methodId: "m1", tenderedMinor: 1000 }), {
    methodId: "m1",
    tenderedMinor: 1000,
    reference: "",
  });

  assert.throws(
    () => parseCreatePaymentInput({ methodId: "m1" }),
    (error: unknown) => issueFields(error).includes("payment"),
  );
  for (const bad of [0, -1, 1.5, "500"]) {
    assert.throws(
      () => parseCreatePaymentInput({ methodId: "m1", amountMinor: bad }),
      (error: unknown) => issueFields(error).includes("amountMinor"),
    );
  }
  assert.throws(
    () => parseCreatePaymentInput({ methodId: "m1", amountMinor: 100, tenderedMinor: 50 }),
    ValidationError,
  );
  assert.throws(
    () => parseCreatePaymentInput({ methodId: "m1", amountMinor: 100, changeMinor: 5 }),
    (error: unknown) => issueFields(error).includes("changeMinor"),
  );
  assert.throws(
    () =>
      parseCreatePaymentInput({
        methodId: "m1",
        amountMinor: 100,
        reference: "x".repeat(201),
      }),
    (error: unknown) => issueFields(error).includes("reference"),
  );
});

test("refund parser validates method, amount, reason, and unknown keys", () => {
  assert.deepEqual(parseCreateRefundInput({ methodId: "m1", amountMinor: 250 }), {
    methodId: "m1",
    amountMinor: 250,
    reason: "",
  });
  assert.deepEqual(
    parseCreateRefundInput({ methodId: "m1", amountMinor: 250, reason: "  Cold order " }),
    { methodId: "m1", amountMinor: 250, reason: "Cold order" },
  );
  assert.throws(
    () => parseCreateRefundInput({ methodId: "m1" }),
    (error: unknown) => issueFields(error).includes("amountMinor"),
  );
  assert.throws(
    () => parseCreateRefundInput({ methodId: "m1", amountMinor: 0 }),
    (error: unknown) => issueFields(error).includes("amountMinor"),
  );
  assert.throws(
    () => parseCreateRefundInput({ methodId: "", amountMinor: 10 }),
    (error: unknown) => issueFields(error).includes("methodId"),
  );
  assert.throws(
    () => parseCreateRefundInput({ methodId: "m1", amountMinor: 10, reason: "x".repeat(301) }),
    (error: unknown) => issueFields(error).includes("reason"),
  );
  assert.throws(
    () => parseCreateRefundInput({ methodId: "m1", amountMinor: 10, netPaidMinor: 10 }),
    (error: unknown) => issueFields(error).includes("netPaidMinor"),
  );
});
