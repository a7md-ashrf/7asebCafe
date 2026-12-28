import assert from "node:assert/strict";
import type { Express } from "express";
import request from "supertest";

export const TEST_JWT_SECRET = "test-jwt-secret-0123456789abcdef";

export const DEFAULT_SETUP_PAYLOAD = {
  storeName: "7aseb Test",
  locale: "ar",
  currency: "EGP",
  country: "EG",
  timezone: "Africa/Cairo",
  taxEnabled: false,
  taxRate: 0,
  ownerName: "Owner",
  username: "owner",
  password: "Password123",
  pin: "1234",
} as const;

export interface SetupResult {
  settings: Record<string, unknown>;
  user: {
    id: string;
    username: string;
    displayName: string;
    role: string;
    active: boolean;
    hasPin: boolean;
  };
}

export interface SessionResult {
  token: string;
  expiresAt: string;
  user: SetupResult["user"];
  permissions: string[];
}

export async function setupStore(
  app: Express,
  overrides: Record<string, unknown> = {},
): Promise<SetupResult> {
  const response = await request(app)
    .post("/api/auth/setup")
    .send({ ...DEFAULT_SETUP_PAYLOAD, ...overrides });
  assert.equal(
    response.status,
    201,
    `setup failed: ${response.status} ${JSON.stringify(response.body)}`,
  );
  return response.body as SetupResult;
}

export async function loginAs(
  app: Express,
  username: string = DEFAULT_SETUP_PAYLOAD.username,
  password: string = DEFAULT_SETUP_PAYLOAD.password,
): Promise<SessionResult> {
  const response = await request(app).post("/api/auth/login").send({ username, password });
  assert.equal(
    response.status,
    200,
    `login failed: ${response.status} ${JSON.stringify(response.body)}`,
  );
  return response.body as SessionResult;
}

export async function setupAndLogin(
  app: Express,
  overrides: Record<string, unknown> = {},
): Promise<SessionResult> {
  await setupStore(app, overrides);
  return loginAs(
    app,
    String(overrides.username ?? DEFAULT_SETUP_PAYLOAD.username),
    String(overrides.password ?? DEFAULT_SETUP_PAYLOAD.password),
  );
}
