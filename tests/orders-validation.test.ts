import assert from "node:assert/strict";
import test from "node:test";
import { ValidationError } from "../shared/errors";
import {
  parseAddOrderItemInput,
  parseCancelOrderInput,
  parseCreateOrderInput,
  parseOrderListQuery,
  parseUpdateOrderInput,
  parseUpdateOrderItemInput,
} from "../shared/orders";

function issueFields(error: unknown): string[] {
  assert.ok(error instanceof ValidationError);
  return error.issues.map((issue) => issue.field);
}

test("create and update order parsers normalize valid inputs and reject totals or prices", () => {
  assert.deepEqual(parseCreateOrderInput({}), {
    orderType: "takeaway",
    tableId: null,
    customerId: null,
    notes: "",
  });
  assert.deepEqual(
    parseCreateOrderInput({
      orderType: "dine_in",
      tableId: " table-1 ",
      customerId: " customer-1 ",
      notes: "  Table 4 ",
    }),
    {
      orderType: "dine_in",
      tableId: "table-1",
      customerId: "customer-1",
      notes: "Table 4",
    },
  );
  assert.throws(
    () => parseCreateOrderInput({ orderType: "dine_in", tableId: 5 }),
    (error: unknown) => issueFields(error).includes("tableId"),
  );
  assert.throws(
    () => parseCreateOrderInput({ orderType: "teleport", totalMinor: 1 }),
    (error: unknown) => {
      const fields = issueFields(error);
      assert.ok(fields.includes("orderType"));
      assert.ok(fields.includes("totalMinor"));
      return true;
    },
  );

  assert.deepEqual(
    parseUpdateOrderInput({
      orderType: "delivery",
      notes: "Gate code 12",
      discount: { type: "percent", basisPoints: 1000 },
      charges: [
        { name: " Service ", type: "percent", basisPoints: 500, taxable: true },
        { name: "Delivery", type: "fixed", amountMinor: 300, taxable: false },
      ],
    }),
    {
      orderType: "delivery",
      notes: "Gate code 12",
      discount: { type: "percent", basisPoints: 1000 },
      charges: [
        {
          name: "Service",
          adjustment: { type: "percent", basisPoints: 500 },
          taxable: true,
        },
        {
          name: "Delivery",
          adjustment: { type: "fixed", amountMinor: 300 },
          taxable: false,
        },
      ],
    },
  );
  assert.deepEqual(parseUpdateOrderInput({ discount: null, charges: [] }), {
    discount: null,
    charges: [],
  });
  assert.throws(() => parseUpdateOrderInput({}), ValidationError);
  assert.throws(
    () => parseUpdateOrderInput({ totalMinor: 1, discount: { type: "percent", basisPoints: 1 } }),
    (error: unknown) => issueFields(error).includes("totalMinor"),
  );
  assert.throws(
    () => parseUpdateOrderInput({ discount: { type: "fixed", amountMinor: 10, basisPoints: 100 } }),
    ValidationError,
  );
  assert.throws(
    () => parseUpdateOrderInput({ discount: { type: "percent", basisPoints: 10_001 } }),
    ValidationError,
  );
  assert.throws(
    () => parseUpdateOrderInput({ charges: [{ type: "fixed", amountMinor: 1 }] }),
    (error: unknown) => issueFields(error).includes("charges[0].name"),
  );
});

test("order item parsers validate quantities, add-ons, and reject price tampering fields", () => {
  assert.deepEqual(
    parseAddOrderItemInput({
      productId: " prod-1 ",
      variantId: " var-1 ",
      addons: [{ addonId: "addon-1", quantity: 2 }, { addonId: "addon-2" }],
      notes: "  no sugar ",
    }),
    {
      productId: "prod-1",
      variantId: "var-1",
      quantity: 1,
      notes: "no sugar",
      addons: [
        { addonId: "addon-1", quantity: 2 },
        { addonId: "addon-2", quantity: 1 },
      ],
    },
  );

  for (const field of ["priceMinor", "unitPriceMinor", "lineTotalMinor"]) {
    assert.throws(
      () =>
        parseAddOrderItemInput({
          productId: "prod-1",
          quantity: 1,
          [field]: 1,
        }),
      (error: unknown) => issueFields(error).includes(field),
    );
  }
  assert.throws(
    () =>
      parseAddOrderItemInput({
        productId: "prod-1",
        quantity: 0,
        addons: [{ addonId: "addon-1" }, { addonId: "addon-1" }],
      }),
    (error: unknown) => {
      const fields = issueFields(error);
      assert.ok(fields.includes("quantity"));
      assert.ok(fields.includes("addons[1].addonId"));
      return true;
    },
  );

  assert.deepEqual(parseUpdateOrderItemInput({ quantity: 3, addons: [] }), {
    quantity: 3,
    addons: [],
  });
  assert.throws(() => parseUpdateOrderItemInput({}), ValidationError);
  assert.throws(
    () => parseUpdateOrderItemInput({ unitPriceMinor: 1 }),
    (error: unknown) => issueFields(error).includes("unitPriceMinor"),
  );
});

test("cancel and list query parsers validate optional values", () => {
  assert.deepEqual(parseCancelOrderInput(undefined), {});
  assert.deepEqual(parseCancelOrderInput({}), {});
  assert.deepEqual(parseCancelOrderInput({ reason: "  Customer left " }), {
    reason: "Customer left",
  });
  assert.throws(() => parseCancelOrderInput({ reason: 1 }), ValidationError);
  assert.throws(() => parseCancelOrderInput({ reason: "x".repeat(201) }), ValidationError);
  assert.throws(() => parseCancelOrderInput({ extra: true }), ValidationError);

  assert.deepEqual(parseOrderListQuery({ status: "open", orderType: "dine_in", ignored: "x" }), {
    status: "open",
    orderType: "dine_in",
  });
  assert.deepEqual(parseOrderListQuery({}), {});
  assert.throws(() => parseOrderListQuery({ status: "paid" }), ValidationError);
  assert.throws(() => parseOrderListQuery({ orderType: "unknown" }), ValidationError);
});
