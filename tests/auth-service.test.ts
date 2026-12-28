import assert from "node:assert/strict";
import test from "node:test";
import {
  closeDatabase,
  MIGRATIONS,
  openDatabase,
  runMigrations,
  type SqliteDatabase,
} from "../main/db";
import { createAuthService, type AuthServiceOptions } from "../main/services/auth-service";
import { listAuditEvents } from "../main/services/audit-log";
import { ServiceError } from "../main/services/service-error";
import { createUser } from "../main/services/users-service";
import { DEFAULT_SETUP_PAYLOAD, TEST_JWT_SECRET } from "./helpers/auth-fixtures";

interface ServiceFixture {
  database: SqliteDatabase;
  service: ReturnType<typeof createAuthService>;
}

function createFixture(overrides: Partial<AuthServiceOptions> = {}): ServiceFixture {
  const database = openDatabase(":memory:");
  runMigrations(database, MIGRATIONS);
  const service = createAuthService({
    database,
    jwtSecret: TEST_JWT_SECRET,
    ...overrides,
  });
  return { database, service };
}

test("setup, login, token validation, expiry, and logout lifecycle", async () => {
  let now = new Date("2026-03-01T10:00:00.000Z");
  const { database, service } = createFixture({ now: () => now, sessionTtlSeconds: 3600 });

  try {
    assert.deepEqual(service.getStatus(), { setupCompleted: false });

    const setup = await service.setup(DEFAULT_SETUP_PAYLOAD);
    assert.equal(setup.user.role, "owner");
    assert.equal(setup.user.username, "owner");
    assert.equal(setup.settings.setupCompleted, true);
    assert.equal(service.getStatus().setupCompleted, true);
    assert.equal(listAuditEvents(database)[0]?.action, "setup.completed");

    await assert.rejects(
      service.setup(DEFAULT_SETUP_PAYLOAD),
      (error: unknown) =>
        error instanceof ServiceError &&
        error.status === 409 &&
        error.code === "setup_already_completed",
    );

    await assert.rejects(
      service.login({ username: "owner", password: "WrongPassword1" }),
      (error: unknown) =>
        error instanceof ServiceError &&
        error.status === 401 &&
        error.code === "invalid_credentials",
    );
    assert.equal(listAuditEvents(database)[0]?.action, "auth.login_failed");

    const session = await service.login({
      username: "owner",
      password: "Password123",
    });
    assert.equal(session.expiresAt, "2026-03-01T11:00:00.000Z");
    assert.equal(service.authenticateToken(session.token)?.user.id, setup.user.id);
    assert.equal(service.authenticateToken(`${session.token}tampered`), null);
    assert.equal(service.authenticateToken(undefined), null);

    const authenticated = service.authenticateToken(session.token);
    assert.ok(authenticated);
    service.logout(authenticated);
    assert.equal(service.authenticateToken(session.token), null);

    const nextSession = await service.login({ username: "owner", password: "Password123" });
    now = new Date("2026-03-01T12:00:01.000Z");
    assert.equal(service.authenticateToken(nextSession.token), null);
  } finally {
    closeDatabase(database);
  }
});

test("tokens signed with another secret are rejected", async () => {
  const { database, service } = createFixture();
  const other = createAuthService({
    database,
    jwtSecret: "a-different-secret-that-is-also-long-enough",
  });

  try {
    await service.setup(DEFAULT_SETUP_PAYLOAD);
    const session = await other.login({ username: "owner", password: "Password123" });
    assert.equal(service.authenticateToken(session.token), null);
    assert.equal(other.authenticateToken(session.token)?.user.username, "owner");
  } finally {
    closeDatabase(database);
  }
});

test("quick switch uses user PINs and master PIN management is separate", async () => {
  const { database, service } = createFixture();
  try {
    const setup = await service.setup(DEFAULT_SETUP_PAYLOAD);
    const owner = setup.user;

    const cashier = await createUser(
      database,
      {
        username: "cashier1",
        displayName: "Cashier One",
        role: "cashier",
        password: "CashierPass1",
        pin: "5678",
      },
      { actor: owner },
    );
    const manager = await createUser(
      database,
      {
        username: "manager1",
        displayName: "Manager One",
        role: "manager",
        password: "ManagerPass1",
      },
      { actor: owner },
    );

    assert.deepEqual(service.listQuickSwitchUsers(), [
      { id: owner.id, displayName: owner.displayName, role: "owner" },
      { id: cashier.id, displayName: cashier.displayName, role: "cashier" },
    ]);

    const switched = await service.quickSwitch({ userId: cashier.id, pin: "5678" });
    assert.equal(switched.user.id, cashier.id);
    assert.equal(service.authenticateToken(switched.token)?.user.role, "cashier");

    await assert.rejects(
      service.quickSwitch({ userId: manager.id, pin: "1234" }),
      (error: unknown) => error instanceof ServiceError && error.status === 401,
    );
    await assert.rejects(
      service.quickSwitch({ userId: cashier.id, pin: "0000" }),
      (error: unknown) => error instanceof ServiceError && error.status === 401,
    );

    await assert.rejects(
      service.verifyMasterPin({ pin: "9999" }, owner),
      (error: unknown) =>
        error instanceof ServiceError &&
        error.status === 409 &&
        error.code === "master_pin_not_set",
    );

    await service.setMasterPin({ pin: "9999" }, owner);
    assert.equal(await service.verifyMasterPin({ pin: "9999" }, owner), true);
    await assert.rejects(
      service.verifyMasterPin({ pin: "1111" }, owner),
      (error: unknown) =>
        error instanceof ServiceError &&
        error.status === 401 &&
        error.code === "invalid_master_pin",
    );

    const actions = listAuditEvents(database).map((event) => event.action);
    assert.ok(actions.includes("auth.master_pin_set"));
    assert.ok(actions.includes("auth.master_pin_verified"));
    assert.ok(actions.includes("auth.master_pin_verification_failed"));
    assert.ok(service.listQuickSwitchUsers().every((user) => user.id !== manager.id));
  } finally {
    closeDatabase(database);
  }
});
