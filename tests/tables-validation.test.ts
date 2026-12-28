import assert from "node:assert/strict";
import test from "node:test";
import { ValidationError } from "../shared/errors";
import { parseUpdateKitchenItemsInput } from "../shared/kitchen";
import {
  parseCreateFloor,
  parseCreateTable,
  parseUpdateFloor,
  parseUpdateTable,
} from "../shared/tables";

function issueFields(error: unknown): string[] {
  assert.ok(error instanceof ValidationError);
  return error.issues.map((issue) => issue.field);
}

test("floor and table parsers normalize inputs and reject invalid values", () => {
  assert.deepEqual(parseCreateFloor({ name: "  Main Hall " }), {
    name: "Main Hall",
    sortOrder: 0,
  });
  assert.deepEqual(parseCreateFloor({ name: "Terrace", sortOrder: 2 }), {
    name: "Terrace",
    sortOrder: 2,
  });
  assert.throws(
    () => parseCreateFloor({ name: "", sortOrder: -1, extra: true }),
    (error: unknown) => {
      const fields = issueFields(error);
      assert.ok(fields.includes("name"));
      assert.ok(fields.includes("sortOrder"));
      assert.ok(fields.includes("extra"));
      return true;
    },
  );
  assert.deepEqual(parseUpdateFloor({ sortOrder: 3 }), { sortOrder: 3 });
  assert.throws(() => parseUpdateFloor({}), ValidationError);

  assert.deepEqual(parseCreateTable({ floorId: " f1 ", name: " T1 " }), {
    floorId: "f1",
    name: "T1",
    seats: 4,
    sortOrder: 0,
    active: true,
  });
  assert.deepEqual(
    parseCreateTable({
      floorId: "f1",
      name: "T2",
      seats: 0,
      sortOrder: 5,
      active: false,
    }),
    { floorId: "f1", name: "T2", seats: 0, sortOrder: 5, active: false },
  );
  assert.throws(
    () =>
      parseCreateTable({
        floorId: "",
        name: "x".repeat(61),
        seats: 100,
        sortOrder: -1,
        active: "yes",
      }),
    (error: unknown) => {
      const fields = issueFields(error);
      for (const field of ["floorId", "name", "seats", "sortOrder", "active"]) {
        assert.ok(fields.includes(field), field);
      }
      return true;
    },
  );
  assert.deepEqual(parseUpdateTable({ name: " Patio 2 ", active: false }), {
    name: "Patio 2",
    active: false,
  });
  assert.throws(() => parseUpdateTable({}), ValidationError);
  assert.throws(
    () => parseUpdateTable({ floorId: "f2", seats: -1, unknown: 1 }),
    (error: unknown) => {
      const fields = issueFields(error);
      assert.ok(fields.includes("seats"));
      assert.ok(fields.includes("unknown"));
      return true;
    },
  );
});

test("kitchen item updates require unique ids, a valid status, and no extra fields", () => {
  assert.deepEqual(
    parseUpdateKitchenItemsInput({
      itemIds: [" item-1 ", "item-2"],
      kitchenStatus: "preparing",
    }),
    { itemIds: ["item-1", "item-2"], kitchenStatus: "preparing" },
  );

  assert.throws(
    () => parseUpdateKitchenItemsInput({ itemIds: [], kitchenStatus: "preparing" }),
    (error: unknown) => issueFields(error).includes("itemIds"),
  );
  assert.throws(
    () =>
      parseUpdateKitchenItemsInput({
        itemIds: ["item-1", "item-1"],
        kitchenStatus: "ready",
      }),
    (error: unknown) => issueFields(error).includes("itemIds[1]"),
  );
  assert.throws(
    () => parseUpdateKitchenItemsInput({ itemIds: ["item-1"], kitchenStatus: "cooking" }),
    (error: unknown) => issueFields(error).includes("kitchenStatus"),
  );
  assert.throws(
    () =>
      parseUpdateKitchenItemsInput({
        itemIds: ["item-1"],
        kitchenStatus: "served",
        totalMinor: 1,
      }),
    (error: unknown) => issueFields(error).includes("totalMinor"),
  );
  assert.throws(
    () =>
      parseUpdateKitchenItemsInput({
        itemIds: Array.from({ length: 101 }, (_, index) => `item-${index}`),
        kitchenStatus: "served",
      }),
    (error: unknown) => issueFields(error).includes("itemIds"),
  );
  assert.throws(() => parseUpdateKitchenItemsInput(null), ValidationError);
});
