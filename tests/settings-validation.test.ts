import assert from "node:assert/strict";
import test from "node:test";
import { ValidationError } from "../shared/errors";
import {
  applySettingsPatch,
  DEFAULT_APP_SETTINGS,
  isValidTimeZone,
  parseSettingsPatch,
  resolveStoredSettings,
} from "../shared/settings";

test("parseSettingsPatch trims text and normalizes codes and booleans", () => {
  const patch = parseSettingsPatch({
    storeName: "  Café 7aseb  ",
    locale: "en",
    currency: " usd ",
    country: " us ",
    timezone: " Africa/Cairo ",
    setupCompleted: true,
  });

  assert.deepEqual(patch, {
    storeName: "Café 7aseb",
    locale: "en",
    currency: "USD",
    country: "US",
    timezone: "Africa/Cairo",
    setupCompleted: true,
  });
});

test("parseSettingsPatch reports every invalid and unknown field", () => {
  assert.throws(
    () =>
      parseSettingsPatch({
        storeName: "   ",
        locale: "fr",
        currency: "US",
        country: "USA",
        timezone: "Mars/Olympus",
        setupCompleted: "yes",
        extra: true,
      }),
    (error: unknown) => {
      assert.ok(error instanceof ValidationError);
      assert.deepEqual(
        error.issues.map((issue) => issue.field),
        ["storeName", "locale", "currency", "country", "timezone", "setupCompleted", "extra"],
      );
      return true;
    },
  );
});

test("parseSettingsPatch rejects non-objects and empty payloads", () => {
  for (const input of [null, "settings", 42, [], {}]) {
    assert.throws(() => parseSettingsPatch(input), ValidationError);
  }
});

test("applySettingsPatch updates only supplied keys and keeps defaults", () => {
  const updated = applySettingsPatch(DEFAULT_APP_SETTINGS, {
    storeName: "Seven",
    locale: "en",
  });

  assert.deepEqual(updated, {
    ...DEFAULT_APP_SETTINGS,
    storeName: "Seven",
    locale: "en",
  });
});

test("resolveStoredSettings keeps valid stored fields and repairs invalid ones", () => {
  const resolved = resolveStoredSettings({
    storeName: "  Stored Café ",
    locale: "fr",
    currency: " usd ",
    country: "eg",
    timezone: "Not/AZone",
    setupCompleted: "yes",
    extra: 1,
  });

  assert.deepEqual(resolved, {
    ...DEFAULT_APP_SETTINGS,
    storeName: "Stored Café",
    currency: "USD",
    country: "EG",
  });
  assert.deepEqual(resolveStoredSettings(null), DEFAULT_APP_SETTINGS);
  assert.deepEqual(resolveStoredSettings("corrupt"), DEFAULT_APP_SETTINGS);
});

test("parseSettingsPatch validates tax flags and rates with two-decimal precision", () => {
  assert.deepEqual(parseSettingsPatch({ taxEnabled: true, taxRate: 14.25 }), {
    taxEnabled: true,
    taxRate: 14.25,
  });

  for (const input of [
    { taxEnabled: "yes" },
    { taxRate: -1 },
    { taxRate: 100.01 },
    { taxRate: 14.255 },
    { taxRate: Number.NaN },
    { taxRate: "14" },
  ]) {
    assert.throws(() => parseSettingsPatch(input), ValidationError);
  }
});

test("timezone validation accepts IANA zones and rejects invalid values", () => {
  assert.equal(isValidTimeZone("UTC"), true);
  assert.equal(isValidTimeZone("Africa/Cairo"), true);
  assert.equal(isValidTimeZone("Invalid/Zone"), false);
  assert.equal(isValidTimeZone(""), false);
});
