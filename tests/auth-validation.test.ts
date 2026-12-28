import assert from "node:assert/strict";
import test from "node:test";
import {
  parseCreateUserInput,
  parseLoginInput,
  parsePinInput,
  parseQuickSwitchInput,
  parseSetupInput,
  parseUpdateUserInput,
} from "../shared/auth";
import { ValidationError } from "../shared/errors";
import { DEFAULT_SETUP_PAYLOAD } from "./helpers/auth-fixtures";

function issueFields(error: unknown): string[] {
  assert.ok(error instanceof ValidationError);
  return error.issues.map((issue) => issue.field);
}

test("parseSetupInput validates all store, owner, and tax fields and normalizes values", () => {
  const parsed = parseSetupInput({
    ...DEFAULT_SETUP_PAYLOAD,
    storeName: "  Café 7aseb ",
    currency: "egp",
    country: "eg",
    username: " OWNER ",
    ownerName: "  Store Owner ",
    taxEnabled: true,
    taxRate: 14.25,
  });

  assert.deepEqual(parsed.settings, {
    storeName: "Café 7aseb",
    locale: "ar",
    currency: "EGP",
    country: "EG",
    timezone: "Africa/Cairo",
    taxEnabled: true,
    taxRate: 14.25,
  });
  assert.deepEqual(parsed.owner, {
    username: "owner",
    displayName: "Store Owner",
    password: DEFAULT_SETUP_PAYLOAD.password,
    pin: DEFAULT_SETUP_PAYLOAD.pin,
  });
});

test("parseSetupInput requires every setup field and rejects invalid values and unknown keys", () => {
  assert.throws(
    () => parseSetupInput({ storeName: "Only a name" }),
    (error: unknown) => {
      const fields = issueFields(error);
      for (const field of [
        "locale",
        "currency",
        "country",
        "timezone",
        "taxEnabled",
        "taxRate",
        "ownerName",
        "username",
        "password",
      ]) {
        assert.ok(fields.includes(field), field);
      }
      return true;
    },
  );

  assert.throws(
    () =>
      parseSetupInput({
        ...DEFAULT_SETUP_PAYLOAD,
        username: "Owner!",
        password: "short",
        pin: "12ab",
        taxRate: 101,
        setupCompleted: true,
      }),
    (error: unknown) => {
      const fields = issueFields(error);
      for (const field of ["username", "password", "pin", "taxRate", "setupCompleted"]) {
        assert.ok(fields.includes(field), field);
      }
      return true;
    },
  );
});

test("parseLoginInput, parseQuickSwitchInput, and parsePinInput enforce input shapes", () => {
  assert.deepEqual(parseLoginInput({ username: " Owner ", password: "Password123" }), {
    username: "owner",
    password: "Password123",
  });
  assert.throws(() => parseLoginInput({ username: "x", password: "" }), ValidationError);

  assert.deepEqual(parseQuickSwitchInput({ userId: " user-1 ", pin: "1234" }), {
    userId: "user-1",
    pin: "1234",
  });
  assert.throws(
    () => parseQuickSwitchInput({ userId: "", pin: "12" }),
    (error: unknown) => issueFields(error).includes("pin"),
  );

  assert.deepEqual(parsePinInput({ pin: "12345678" }), { pin: "12345678" });
  for (const pin of ["123", "123456789", "12ab", 1234]) {
    assert.throws(() => parsePinInput({ pin }), ValidationError);
  }
});

test("parseCreateUserInput and parseUpdateUserInput validate roles and optional PIN changes", () => {
  assert.deepEqual(
    parseCreateUserInput({
      username: " Cashier.One ",
      displayName: " Front Cashier ",
      role: "cashier",
      password: "Password123",
      pin: "4321",
    }),
    {
      username: "cashier.one",
      displayName: "Front Cashier",
      role: "cashier",
      password: "Password123",
      pin: "4321",
    },
  );
  assert.throws(
    () =>
      parseCreateUserInput({
        username: "ab",
        displayName: "",
        role: "admin",
        password: "weak",
        pin: "12",
        extra: true,
      }),
    (error: unknown) => {
      const fields = issueFields(error);
      for (const field of ["username", "displayName", "role", "password", "pin", "extra"]) {
        assert.ok(fields.includes(field), field);
      }
      return true;
    },
  );

  assert.deepEqual(
    parseUpdateUserInput({
      displayName: " Updated Name ",
      role: "manager",
      active: false,
      password: "NewPassword123",
      pin: null,
    }),
    {
      displayName: "Updated Name",
      role: "manager",
      active: false,
      password: "NewPassword123",
      pin: null,
    },
  );
  assert.throws(() => parseUpdateUserInput({}), ValidationError);
  assert.throws(() => parseUpdateUserInput({ unknown: true }), ValidationError);
});
