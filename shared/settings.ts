import { ValidationError, type ValidationIssue } from "./errors";

export const APP_LOCALES = ["ar", "en"] as const;
export type AppLocale = (typeof APP_LOCALES)[number];

export interface AppSettings {
  storeName: string;
  locale: AppLocale;
  currency: string;
  country: string;
  timezone: string;
  taxEnabled: boolean;
  taxRate: number;
  setupCompleted: boolean;
}

export type SettingsPatch = Partial<AppSettings>;

export const DEFAULT_APP_SETTINGS: Readonly<AppSettings> = Object.freeze({
  storeName: "7aseb",
  locale: "ar",
  currency: "EGP",
  country: "EG",
  timezone: "Africa/Cairo",
  taxEnabled: false,
  taxRate: 0,
  setupCompleted: false,
});

const SETTINGS_FIELDS = [
  "storeName",
  "locale",
  "currency",
  "country",
  "timezone",
  "taxEnabled",
  "taxRate",
  "setupCompleted",
] as const;
type SettingsField = (typeof SETTINGS_FIELDS)[number];
const SETTINGS_FIELD_SET = new Set<string>(SETTINGS_FIELDS);

type FieldResult<T> = { ok: true; value: T } | { ok: false; issue: ValidationIssue };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalid(field: SettingsField, message: string): FieldResult<never> {
  return { ok: false, issue: { field, message } };
}

function validateStoreName(value: unknown): FieldResult<string> {
  if (typeof value !== "string") return invalid("storeName", "Store name must be a string");

  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > 80) {
    return invalid("storeName", "Store name must be between 1 and 80 characters");
  }
  return { ok: true, value: trimmed };
}

function validateLocale(value: unknown): FieldResult<AppLocale> {
  if (value === "ar" || value === "en") return { ok: true, value };
  return invalid("locale", "Locale must be ar or en");
}

function validateCurrency(value: unknown): FieldResult<string> {
  if (typeof value !== "string") return invalid("currency", "Currency must be a string");

  const normalized = value.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(normalized)) {
    return invalid("currency", "Currency must be a three-letter ISO code");
  }
  return { ok: true, value: normalized };
}

function validateCountry(value: unknown): FieldResult<string> {
  if (typeof value !== "string") return invalid("country", "Country must be a string");

  const normalized = value.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(normalized)) {
    return invalid("country", "Country must be a two-letter ISO code");
  }
  return { ok: true, value: normalized };
}

export function isValidTimeZone(value: string): boolean {
  if (value.length < 1 || value.length > 64) return false;

  try {
    return (
      new Intl.DateTimeFormat("en-US", { timeZone: value }).resolvedOptions().timeZone.length > 0
    );
  } catch {
    return false;
  }
}

function validateTimezone(value: unknown): FieldResult<string> {
  if (typeof value !== "string") return invalid("timezone", "Timezone must be a string");

  const trimmed = value.trim();
  if (!isValidTimeZone(trimmed)) {
    return invalid("timezone", "Timezone must be a valid IANA timezone");
  }
  return { ok: true, value: trimmed };
}

function validateSetupCompleted(value: unknown): FieldResult<boolean> {
  if (typeof value === "boolean") return { ok: true, value };
  return invalid("setupCompleted", "setupCompleted must be a boolean");
}

function validateTaxEnabled(value: unknown): FieldResult<boolean> {
  if (typeof value === "boolean") return { ok: true, value };
  return invalid("taxEnabled", "taxEnabled must be a boolean");
}

function validateTaxRate(value: unknown): FieldResult<number> {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return invalid("taxRate", "taxRate must be a number");
  }
  if (value < 0 || value > 100) {
    return invalid("taxRate", "taxRate must be between 0 and 100");
  }
  if (Math.abs(value * 100 - Math.round(value * 100)) > 1e-9) {
    return invalid("taxRate", "taxRate can have at most two decimal places");
  }
  return { ok: true, value };
}

const FIELD_VALIDATORS: {
  [K in SettingsField]: (value: unknown) => FieldResult<AppSettings[K]>;
} = {
  storeName: validateStoreName,
  locale: validateLocale,
  currency: validateCurrency,
  country: validateCountry,
  timezone: validateTimezone,
  taxEnabled: validateTaxEnabled,
  taxRate: validateTaxRate,
  setupCompleted: validateSetupCompleted,
};

function validateField<K extends SettingsField>(
  field: K,
  value: unknown,
): FieldResult<AppSettings[K]> {
  return FIELD_VALIDATORS[field](value) as FieldResult<AppSettings[K]>;
}

export function parseSettingsPatch(input: unknown): SettingsPatch {
  if (!isRecord(input)) {
    throw new ValidationError([
      { field: "settings", message: "Settings payload must be a JSON object" },
    ]);
  }

  const keys = Object.keys(input);
  const issues: ValidationIssue[] = [];
  const patch: Record<string, unknown> = {};

  if (keys.length === 0) {
    issues.push({ field: "settings", message: "At least one setting is required" });
  }

  for (const key of keys) {
    if (!SETTINGS_FIELD_SET.has(key)) {
      issues.push({ field: key, message: "Unknown setting" });
      continue;
    }

    const field = key as SettingsField;
    const result = validateField(field, input[key]);
    if (result.ok) patch[field] = result.value;
    else issues.push(result.issue);
  }

  if (issues.length > 0) throw new ValidationError(issues);
  return patch as SettingsPatch;
}

export function applySettingsPatch(current: AppSettings, patch: SettingsPatch): AppSettings {
  return { ...current, ...patch };
}

export function resolveStoredSettings(stored: unknown): AppSettings {
  const resolved: AppSettings = { ...DEFAULT_APP_SETTINGS };
  if (!isRecord(stored)) return resolved;

  for (const field of SETTINGS_FIELDS) {
    if (!(field in stored)) continue;

    const result = validateField(field, stored[field]);
    if (result.ok) Object.assign(resolved, { [field]: result.value });
  }

  return resolved;
}
