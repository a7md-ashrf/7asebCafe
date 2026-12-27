import { ValidationError, type ValidationIssue } from "./errors";
import { parseSettingsPatch, type SettingsPatch } from "./settings";

export const USER_ROLES = ["owner", "manager", "cashier", "server", "chef"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  hasPin: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

export interface ParsedOwnerAccount {
  username: string;
  displayName: string;
  password: string;
  pin?: string;
}

export interface ParsedSetup {
  settings: SettingsPatch;
  owner: ParsedOwnerAccount;
}

export interface ParsedLogin {
  username: string;
  password: string;
}

export interface ParsedQuickSwitch {
  userId: string;
  pin: string;
}

export interface ParsedPin {
  pin: string;
}

export interface ParsedCreateUser {
  username: string;
  displayName: string;
  role: UserRole;
  password: string;
  pin?: string;
}

export interface ParsedUpdateUser {
  displayName?: string;
  role?: UserRole;
  active?: boolean;
  password?: string;
  pin?: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

type Result<T> = { ok: true; value: T } | { ok: false; issue: ValidationIssue };

function issue(field: string, message: string): Result<never> {
  return { ok: false, issue: { field, message } };
}

function validateUsername(value: unknown, field = "username"): Result<string> {
  if (typeof value !== "string") return issue(field, "Username must be a string");
  const normalized = value.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(normalized)) {
    return issue(
      field,
      "Username must be 3-32 lowercase letters, digits, dots, underscores, or hyphens",
    );
  }
  return { ok: true, value: normalized };
}

function validateDisplayName(value: unknown, field = "displayName"): Result<string> {
  if (typeof value !== "string") return issue(field, "Display name must be a string");
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > 80) {
    return issue(field, "Display name must be between 1 and 80 characters");
  }
  return { ok: true, value: trimmed };
}

function validatePassword(value: unknown, field = "password"): Result<string> {
  if (typeof value !== "string") return issue(field, "Password must be a string");
  if (value.length < 8 || value.length > 128) {
    return issue(field, "Password must be between 8 and 128 characters");
  }
  if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) {
    return issue(field, "Password must contain at least one letter and one digit");
  }
  return { ok: true, value };
}

function validatePin(value: unknown, field = "pin"): Result<string> {
  if (typeof value !== "string" || !/^\d{4,8}$/.test(value)) {
    return issue(field, "PIN must be 4 to 8 digits");
  }
  return { ok: true, value };
}

function validateRole(value: unknown, field = "role"): Result<UserRole> {
  if (typeof value !== "string" || !(USER_ROLES as readonly string[]).includes(value)) {
    return issue(field, `Role must be one of: ${USER_ROLES.join(", ")}`);
  }
  return { ok: true, value: value as UserRole };
}

function validateActive(value: unknown): Result<boolean> {
  if (typeof value !== "boolean") return issue("active", "active must be a boolean");
  return { ok: true, value };
}

export function parseLoginInput(input: unknown): ParsedLogin {
  if (!isRecord(input)) {
    throw new ValidationError([{ field: "login", message: "Login payload must be a JSON object" }]);
  }

  const issues: ValidationIssue[] = [];
  const username = validateUsername(input.username);
  if (!username.ok) issues.push(username.issue);

  let password: string | undefined;
  if (
    typeof input.password !== "string" ||
    input.password.length < 1 ||
    input.password.length > 128
  ) {
    issues.push({ field: "password", message: "Password is required" });
  } else {
    password = input.password;
  }

  if (issues.length > 0) throw new ValidationError(issues);
  return {
    username: (username as { ok: true; value: string }).value,
    password: password as string,
  };
}

const SETUP_SETTING_FIELDS = [
  "storeName",
  "locale",
  "currency",
  "country",
  "timezone",
  "taxEnabled",
  "taxRate",
] as const;
const SETUP_KEYS = new Set<string>([
  ...SETUP_SETTING_FIELDS,
  "ownerName",
  "username",
  "password",
  "pin",
]);

export function parseSetupInput(input: unknown): ParsedSetup {
  if (!isRecord(input)) {
    throw new ValidationError([{ field: "setup", message: "Setup payload must be a JSON object" }]);
  }

  const issues: ValidationIssue[] = [];
  const settingsCandidate: Record<string, unknown> = {};

  for (const key of Object.keys(input)) {
    if (!SETUP_KEYS.has(key)) issues.push({ field: key, message: "Unknown field" });
  }
  for (const field of SETUP_SETTING_FIELDS) {
    if (!(field in input)) {
      issues.push({ field, message: "This setting is required" });
    } else {
      settingsCandidate[field] = input[field];
    }
  }

  let settings: SettingsPatch | undefined;
  if (Object.keys(settingsCandidate).length > 0) {
    try {
      settings = parseSettingsPatch(settingsCandidate);
    } catch (error) {
      if (error instanceof ValidationError) issues.push(...error.issues);
      else throw error;
    }
  }

  const ownerName = validateDisplayName(input.ownerName, "ownerName");
  if (!ownerName.ok) issues.push(ownerName.issue);

  const username = validateUsername(input.username);
  if (!username.ok) issues.push(username.issue);

  const password = validatePassword(input.password);
  if (!password.ok) issues.push(password.issue);

  let pin: string | undefined;
  if (input.pin !== undefined && input.pin !== null && input.pin !== "") {
    const parsedPin = validatePin(input.pin);
    if (!parsedPin.ok) issues.push(parsedPin.issue);
    else pin = parsedPin.value;
  }

  if (issues.length > 0) throw new ValidationError(issues);
  if (!settings)
    throw new ValidationError([{ field: "settings", message: "Settings are required" }]);

  return {
    settings,
    owner: {
      username: (username as { ok: true; value: string }).value,
      displayName: (ownerName as { ok: true; value: string }).value,
      password: (password as { ok: true; value: string }).value,
      ...(pin ? { pin } : {}),
    },
  };
}

export function parseQuickSwitchInput(input: unknown): ParsedQuickSwitch {
  if (!isRecord(input)) {
    throw new ValidationError([{ field: "quickSwitch", message: "Payload must be a JSON object" }]);
  }

  const issues: ValidationIssue[] = [];
  let userId: string | undefined;
  if (
    typeof input.userId !== "string" ||
    input.userId.trim().length < 1 ||
    input.userId.length > 64
  ) {
    issues.push({ field: "userId", message: "User is required" });
  } else {
    userId = input.userId.trim();
  }

  const pin = validatePin(input.pin);
  if (!pin.ok) issues.push(pin.issue);

  if (issues.length > 0) throw new ValidationError(issues);
  return { userId: userId as string, pin: (pin as { ok: true; value: string }).value };
}

export function parsePinInput(input: unknown, field = "pin"): ParsedPin {
  if (!isRecord(input)) {
    throw new ValidationError([{ field, message: "PIN payload must be a JSON object" }]);
  }
  const parsed = validatePin(input.pin, field);
  if (!parsed.ok) throw new ValidationError([parsed.issue]);
  return { pin: parsed.value };
}

const CREATE_USER_KEYS = new Set(["username", "displayName", "role", "password", "pin"]);

export function parseCreateUserInput(input: unknown): ParsedCreateUser {
  if (!isRecord(input)) {
    throw new ValidationError([{ field: "user", message: "User payload must be a JSON object" }]);
  }

  const issues: ValidationIssue[] = [];
  for (const key of Object.keys(input)) {
    if (!CREATE_USER_KEYS.has(key)) issues.push({ field: key, message: "Unknown field" });
  }

  const username = validateUsername(input.username);
  if (!username.ok) issues.push(username.issue);
  const displayName = validateDisplayName(input.displayName);
  if (!displayName.ok) issues.push(displayName.issue);
  const role = validateRole(input.role);
  if (!role.ok) issues.push(role.issue);
  const password = validatePassword(input.password);
  if (!password.ok) issues.push(password.issue);

  let pin: string | undefined;
  if (input.pin !== undefined && input.pin !== null && input.pin !== "") {
    const parsedPin = validatePin(input.pin);
    if (!parsedPin.ok) issues.push(parsedPin.issue);
    else pin = parsedPin.value;
  }

  if (issues.length > 0) throw new ValidationError(issues);
  return {
    username: (username as { ok: true; value: string }).value,
    displayName: (displayName as { ok: true; value: string }).value,
    role: (role as { ok: true; value: UserRole }).value,
    password: (password as { ok: true; value: string }).value,
    ...(pin ? { pin } : {}),
  };
}

const UPDATE_USER_KEYS = new Set(["displayName", "role", "active", "password", "pin"]);

export function parseUpdateUserInput(input: unknown): ParsedUpdateUser {
  if (!isRecord(input)) {
    throw new ValidationError([{ field: "user", message: "User payload must be a JSON object" }]);
  }

  const keys = Object.keys(input);
  const issues: ValidationIssue[] = [];
  if (keys.length === 0) issues.push({ field: "user", message: "At least one field is required" });

  for (const key of keys) {
    if (!UPDATE_USER_KEYS.has(key)) issues.push({ field: key, message: "Unknown field" });
  }

  const patch: ParsedUpdateUser = {};
  if ("displayName" in input) {
    const result = validateDisplayName(input.displayName);
    if (result.ok) patch.displayName = result.value;
    else issues.push(result.issue);
  }
  if ("role" in input) {
    const result = validateRole(input.role);
    if (result.ok) patch.role = result.value;
    else issues.push(result.issue);
  }
  if ("active" in input) {
    const result = validateActive(input.active);
    if (result.ok) patch.active = result.value;
    else issues.push(result.issue);
  }
  if ("password" in input) {
    const result = validatePassword(input.password);
    if (result.ok) patch.password = result.value;
    else issues.push(result.issue);
  }
  if ("pin" in input) {
    if (input.pin === null) {
      patch.pin = null;
    } else {
      const result = validatePin(input.pin);
      if (result.ok) patch.pin = result.value;
      else issues.push(result.issue);
    }
  }

  if (issues.length > 0) throw new ValidationError(issues);
  return patch;
}
