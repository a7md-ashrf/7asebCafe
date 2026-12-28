import assert from "node:assert/strict";
import test from "node:test";
import { ValidationError } from "../shared/errors";
import {
  deriveStockStatus,
  parseInventoryItemInput,
  parseInventoryListQuery,
  parseInventoryMovementInput,
  parseInventoryMovementListQuery,
  parseRecipeInput,
  parseSupplierInput,
  parseSupplierListQuery,
  parseUpdateInventoryItemInput,
  parseUpdateSupplierInput,
} from "../shared/inventory";

function expectIssues(run: () => unknown, fields: string[]): void {
  assert.throws(run, (error: unknown) => {
    assert.ok(error instanceof ValidationError);
    const actual = error.issues.map((issue) => issue.field);
    for (const field of fields) {
      assert.ok(actual.includes(field), `${field} in ${JSON.stringify(actual)}`);
    }
    return true;
  });
}

test("supplier parsers normalize optional fields and reject unknown or invalid values", () => {
  assert.deepEqual(parseSupplierInput({ name: "  Roasters Co " }), {
    name: "Roasters Co",
    contactName: "",
    phone: "",
    email: "",
    notes: "",
    active: true,
  });
  assert.deepEqual(
    parseSupplierInput({
      name: "Roasters Co",
      contactName: " Mona ",
      phone: " +20 100 123",
      email: " orders@roasters.test ",
      notes: " Main ",
      active: false,
    }),
    {
      name: "Roasters Co",
      contactName: "Mona",
      phone: "+20 100 123",
      email: "orders@roasters.test",
      notes: "Main",
      active: false,
    },
  );
  expectIssues(
    () => parseSupplierInput({ name: "", email: "bad", notes: "x".repeat(501), extra: 1 }),
    ["name", "email", "notes", "extra"],
  );
  assert.deepEqual(parseUpdateSupplierInput({ active: false }), { active: false });
  assert.deepEqual(parseUpdateSupplierInput({ contactName: "  " }), { contactName: "" });
  expectIssues(() => parseUpdateSupplierInput({}), ["supplier"]);
  expectIssues(
    () => parseSupplierListQuery({ search: "x".repeat(101), active: "yes" }),
    ["search", "active"],
  );
  assert.deepEqual(parseSupplierListQuery({ search: " roast ", active: "true" }), {
    search: "roast",
    active: true,
  });
});

test("inventory item parsers apply defaults and keep stock changes out of patches", () => {
  assert.deepEqual(parseInventoryItemInput({ name: " Coffee Beans ", unit: " g " }), {
    name: "Coffee Beans",
    unit: "g",
    supplierId: null,
    reorderLevelMilli: 0,
    openingStockMilli: 0,
    notes: "",
    active: true,
  });
  assert.deepEqual(
    parseInventoryItemInput({
      name: "Milk",
      unit: "ml",
      supplierId: " sup1 ",
      reorderLevelMilli: 1000,
      openingStockMilli: 5000,
      notes: " Chilled ",
      active: false,
    }),
    {
      name: "Milk",
      unit: "ml",
      supplierId: "sup1",
      reorderLevelMilli: 1000,
      openingStockMilli: 5000,
      notes: "Chilled",
      active: false,
    },
  );
  expectIssues(
    () =>
      parseInventoryItemInput({
        name: "",
        unit: "",
        supplierId: "",
        reorderLevelMilli: -1,
        openingStockMilli: 1.5,
        active: "yes",
        stockMilli: 100,
      }),
    [
      "name",
      "unit",
      "supplierId",
      "reorderLevelMilli",
      "openingStockMilli",
      "active",
      "stockMilli",
    ],
  );
  assert.deepEqual(parseUpdateInventoryItemInput({ supplierId: null, reorderLevelMilli: 0 }), {
    supplierId: null,
    reorderLevelMilli: 0,
  });
  expectIssues(
    () => parseUpdateInventoryItemInput({ openingStockMilli: 500 }),
    ["openingStockMilli"],
  );
  expectIssues(() => parseUpdateInventoryItemInput({}), ["item"]);
  expectIssues(() => parseUpdateInventoryItemInput({ supplierId: "x".repeat(65) }), ["supplierId"]);
  assert.deepEqual(parseInventoryListQuery({ search: " milk ", active: "false" }), {
    search: "milk",
    active: false,
  });
  expectIssues(() => parseInventoryListQuery({ active: "maybe" }), ["active"]);
});

test("movement parsers enforce manual types, quantities, and reasons", () => {
  assert.deepEqual(parseInventoryMovementInput({ type: "purchase", quantityMilli: 2500 }), {
    type: "purchase",
    quantityMilli: 2500,
    note: "",
  });
  assert.deepEqual(
    parseInventoryMovementInput({
      type: "adjustment",
      quantityMilli: -1000,
      note: " Count ",
    }),
    { type: "adjustment", quantityMilli: -1000, note: "Count" },
  );
  assert.deepEqual(
    parseInventoryMovementInput({ type: "waste", quantityMilli: 500, note: "Expired" }),
    { type: "waste", quantityMilli: 500, note: "Expired" },
  );
  expectIssues(
    () => parseInventoryMovementInput({ type: "opening", quantityMilli: 100 }),
    ["type"],
  );
  expectIssues(
    () => parseInventoryMovementInput({ type: "usage", quantityMilli: 100, note: "x" }),
    ["type"],
  );
  expectIssues(
    () => parseInventoryMovementInput({ type: "purchase", quantityMilli: 0 }),
    ["quantityMilli"],
  );
  expectIssues(
    () => parseInventoryMovementInput({ type: "purchase", quantityMilli: -5 }),
    ["quantityMilli"],
  );
  expectIssues(() => parseInventoryMovementInput({ type: "waste", quantityMilli: 100 }), ["note"]);
  expectIssues(
    () => parseInventoryMovementInput({ type: "adjustment", quantityMilli: 0, note: "fix" }),
    ["quantityMilli"],
  );
  expectIssues(
    () => parseInventoryMovementInput({ type: "adjustment", quantityMilli: 100 }),
    ["note"],
  );
  expectIssues(
    () => parseInventoryMovementInput({ type: "purchase", quantityMilli: 100, extra: 1 }),
    ["extra"],
  );
});

test("movement list queries and recipe parsers validate filters and ingredient bounds", () => {
  assert.deepEqual(parseInventoryMovementListQuery({}), { limit: 50 });
  assert.deepEqual(
    parseInventoryMovementListQuery({ itemId: " item-1 ", type: "usage", limit: "200" }),
    { itemId: "item-1", type: "usage", limit: 200 },
  );
  expectIssues(
    () => parseInventoryMovementListQuery({ type: "transfer", limit: "201", itemId: " " }),
    ["type", "limit", "itemId"],
  );
  expectIssues(() => parseInventoryMovementListQuery({ limit: "0" }), ["limit"]);
  assert.deepEqual(parseRecipeInput({ items: [] }), { items: [] });
  assert.deepEqual(
    parseRecipeInput({
      items: [
        { itemId: "coffee", quantityMilli: 18000 },
        { itemId: "milk", quantityMilli: 150000 },
      ],
    }),
    {
      items: [
        { itemId: "coffee", quantityMilli: 18000 },
        { itemId: "milk", quantityMilli: 150000 },
      ],
    },
  );
  expectIssues(() => parseRecipeInput({ items: [], extra: true }), ["extra"]);
  expectIssues(() => parseRecipeInput({ items: "bad" }), ["items"]);
  expectIssues(
    () =>
      parseRecipeInput({
        items: [
          { itemId: "coffee", quantityMilli: 0 },
          { itemId: "coffee", quantityMilli: 1000 },
          { itemId: "milk", quantityMilli: 1000, note: "x" },
        ],
      }),
    ["items[0].quantityMilli", "items[1].itemId", "items[2].note"],
  );
  assert.equal(deriveStockStatus(0, 0), "out");
  assert.equal(deriveStockStatus(-1000, 500), "out");
  assert.equal(deriveStockStatus(1000, 0), "ok");
  assert.equal(deriveStockStatus(1000, 1000), "low");
  assert.equal(deriveStockStatus(500, 1000), "low");
  assert.equal(deriveStockStatus(1001, 1000), "ok");
});
