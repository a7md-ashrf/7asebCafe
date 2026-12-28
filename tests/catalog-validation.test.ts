import assert from "node:assert/strict";
import test from "node:test";
import {
  parseAddonGroupIdsInput,
  parseCreateAddon,
  parseCreateAddonGroup,
  parseCreateCategory,
  parseCreateProduct,
  parseCreateVariant,
  parseImageDataUrl,
  parseProductListQuery,
  parseUpdateAddonGroup,
  parseUpdateProduct,
  parseUpdateVariant,
} from "../shared/catalog";
import { parseCsv, parseCsvBody, toCsv } from "../shared/csv";
import { ValidationError } from "../shared/errors";

function issueFields(error: unknown): string[] {
  assert.ok(error instanceof ValidationError);
  return error.issues.map((issue) => issue.field);
}

test("category and product parsers apply defaults and reject invalid values", () => {
  assert.deepEqual(parseCreateCategory({ name: "  Coffee  " }), {
    name: "Coffee",
    sortOrder: 0,
    active: true,
  });
  assert.throws(
    () => parseCreateCategory({ name: "", sortOrder: -1, active: "yes", extra: true }),
    (error: unknown) => {
      const fields = issueFields(error);
      for (const field of ["name", "sortOrder", "active", "extra"]) {
        assert.ok(fields.includes(field), field);
      }
      return true;
    },
  );

  assert.deepEqual(
    parseCreateProduct({
      name: "Espresso",
      sku: "  ESP-1 ",
      categoryId: " cat-1 ",
      priceMinor: 1500,
    }),
    {
      name: "Espresso",
      description: "",
      sku: "ESP-1",
      categoryId: "cat-1",
      priceMinor: 1500,
      sortOrder: 0,
      active: true,
    },
  );
  assert.deepEqual(parseUpdateProduct({ sku: "", categoryId: null, priceMinor: 0 }), {
    sku: null,
    categoryId: null,
    priceMinor: 0,
  });
  assert.throws(() => parseCreateProduct({ name: "Bad", priceMinor: 1.5 }), ValidationError);
  assert.throws(() => parseUpdateProduct({}), ValidationError);
});

test("addon group, addon, and variant parsers validate bounds and fields", () => {
  assert.deepEqual(parseCreateAddonGroup({ name: "Milk", required: true, maxSelections: 2 }), {
    name: "Milk",
    description: "",
    required: true,
    minSelections: 0,
    maxSelections: 2,
    sortOrder: 0,
    active: true,
  });
  assert.throws(
    () => parseCreateAddonGroup({ name: "Invalid", minSelections: 3, maxSelections: 2 }),
    (error: unknown) => issueFields(error).includes("maxSelections"),
  );
  assert.deepEqual(parseUpdateAddonGroup({ required: false, maxSelections: null }), {
    required: false,
    maxSelections: null,
  });

  assert.deepEqual(parseCreateAddon({ name: "Oat" }), {
    name: "Oat",
    priceMinor: 0,
    sortOrder: 0,
    active: true,
  });
  assert.deepEqual(parseCreateVariant({ name: "Large", priceMinor: 2200 }), {
    name: "Large",
    priceMinor: 2200,
    sortOrder: 0,
    active: true,
  });
  assert.deepEqual(parseUpdateVariant({ active: false }), { active: false });
  assert.throws(() => parseCreateVariant({ name: "Large", priceMinor: -1 }), ValidationError);
});

test("product list query, addon ids, and image data URLs are validated", () => {
  assert.deepEqual(parseProductListQuery({ search: " coffee ", active: "true", extra: "x" }), {
    search: "coffee",
    active: true,
  });
  assert.deepEqual(parseProductListQuery({ active: "false", categoryId: "cat-1" }), {
    categoryId: "cat-1",
    active: false,
  });
  assert.throws(() => parseProductListQuery({ active: "maybe" }), ValidationError);

  assert.deepEqual(parseAddonGroupIdsInput({ addonGroupIds: ["a", " b ", "a"] }), {
    addonGroupIds: ["a", "b"],
  });
  assert.throws(() => parseAddonGroupIdsInput({ addonGroupIds: "a" }), ValidationError);

  assert.deepEqual(parseImageDataUrl({ dataUrl: "data:image/png;base64,AAAA" }), {
    mimeType: "image/png",
    base64: "AAAA",
  });
  for (const dataUrl of [
    "data:image/svg+xml;base64,AAAA",
    "not-a-data-url",
    "data:text/plain;base64,AAAA",
  ]) {
    assert.throws(() => parseImageDataUrl({ dataUrl }), ValidationError);
  }
});

test("CSV parser and serializer handle quoting, newlines, BOM, and empty fields", () => {
  const csv = '\uFEFFname,description\r\n"Espresso, double","Line one\nLine ""two"""\r\nTea,""\r\n';
  const rows = parseCsv(csv);
  assert.deepEqual(rows, [
    ["name", "description"],
    ["Espresso, double", 'Line one\nLine "two"'],
    ["Tea", ""],
  ]);

  const serialized = toCsv(rows);
  assert.deepEqual(parseCsv(serialized), rows);
  assert.equal(serialized.includes('"Espresso, double"'), true);
  assert.equal(serialized.includes('"Line one\nLine ""two"""'), true);
  assert.throws(() => parseCsv('name\n"unterminated'), /Unterminated quoted field/);

  assert.equal(parseCsvBody({ csv: "a,b\n" }), "a,b\n");
  for (const input of [null, {}, { csv: "" }, { csv: "x".repeat(2_000_001) }]) {
    assert.throws(() => parseCsvBody(input), ValidationError);
  }
});
