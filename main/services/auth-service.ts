import { randomUUID } from "node:crypto";
import jwt, { type JwtPayload } from "jsonwebtoken";
import {
  parseLoginInput,
  parsePinInput,
  parseQuickSwitchInput,
  parseSetupInput,
  type PublicUser,
  type UserRole,
} from "../../shared/auth";
import { permissionsForRole, type Permission } from "../../shared/permissions";
import { applySettingsPatch, type AppSettings } from "../../shared/settings";
import type { SqliteDatabase } from "../db/connection";
import { getJsonSetting, setJsonSetting } from "../db/settings-repository";
import { getSessionById, insertSession, revokeSession } from "../db/session-repository";
import {
  countUsers,
  getUserById,
  getUserByUsername,
  insertUserRow,
  listUserRows,
  setLastLoginAt,
  toPublicUser,
  type UserRow,
} from "../db/user-repository";
import { recordAuditEvent } from "./audit-log";
import { hashSecret, verifySecret } from "./credentials";
import { ServiceError } from "./service-error";
import { getAppSettings, saveAppSettings } from "./settings-service";

const SESSION_ISSUER = "7aseb-pos";
const SESSION_AUDIENCE = "7aseb-api";
const DEFAULT_SESSION_TTL_SECONDS = 12 * 60 * 60;
const MASTER_PIN_SETTING_KEY = "auth.masterPinHash";

export interface AuthServiceOptions {
  database: SqliteDatabase;
  jwtSecret: string;
  now?: () => Date;
  sessionTtlSeconds?: number;
}

export interface AuthRequestContext {
  operationId?: string;
}

export interface AuthenticatedSession {
  user: PublicUser;
  sessionId: string;
  expiresAt: string;
}

export interface SessionResponse {
  token: string;
  expiresAt: string;
  user: PublicUser;
  permissions: Permission[];
}

export interface SetupResult {
  settings: AppSettings;
  user: PublicUser;
}

export interface QuickSwitchUser {
  id: string;
  displayName: string;
  role: UserRole;
}

export function createAuthService(options: AuthServiceOptions) {
  const { database } = options;
  if (options.jwtSecret.length < 32) {
    throw new Error("JWT secret must be at least 32 characters");
  }

  const jwtSecret = options.jwtSecret;
  const now = options.now ?? (() => new Date());
  const sessionTtlSeconds = options.sessionTtlSeconds ?? DEFAULT_SESSION_TTL_SECONDS;

  function issueSession(user: UserRow, issuedAt: Date): SessionResponse {
    const sessionId = randomUUID();
    const expiresAt = new Date(issuedAt.getTime() + sessionTtlSeconds * 1000).toISOString();
    const createdAt = issuedAt.toISOString();

    insertSession(database, {
      id: sessionId,
      userId: user.id,
      createdAt,
      expiresAt,
    });
    setLastLoginAt(database, user.id, createdAt);

    const token = jwt.sign({}, jwtSecret, {
      algorithm: "HS256",
      issuer: SESSION_ISSUER,
      audience: SESSION_AUDIENCE,
      subject: user.id,
      jwtid: sessionId,
      expiresIn: sessionTtlSeconds,
    });

    return {
      token,
      expiresAt,
      user: toPublicUser({ ...user, last_login_at: createdAt }),
      permissions: permissionsForRole(user.role),
    };
  }

  function authenticateToken(token: string | undefined): AuthenticatedSession | null {
    if (!token) return null;

    let decoded: string | JwtPayload;
    try {
      decoded = jwt.verify(token, jwtSecret, {
        algorithms: ["HS256"],
        issuer: SESSION_ISSUER,
        audience: SESSION_AUDIENCE,
      });
    } catch {
      return null;
    }
    if (typeof decoded !== "object" || decoded === null) return null;

    const subject = typeof decoded.sub === "string" ? decoded.sub : null;
    const sessionId = typeof decoded.jti === "string" ? decoded.jti : null;
    if (!subject || !sessionId) return null;

    const session = getSessionById(database, sessionId);
    if (!session || session.user_id !== subject || session.revoked_at !== null) return null;

    const expiresAtMs = Date.parse(session.expires_at);
    if (!Number.isFinite(expiresAtMs) || expiresAtMs <= now().getTime()) return null;

    const user = getUserById(database, subject);
    if (!user || user.active !== 1) return null;

    return {
      user: toPublicUser(user),
      sessionId: session.id,
      expiresAt: session.expires_at,
    };
  }

  return {
    getStatus(): { setupCompleted: boolean } {
      return { setupCompleted: getAppSettings(database).setupCompleted };
    },

    async setup(input: unknown, context: AuthRequestContext = {}): Promise<SetupResult> {
      const parsed = parseSetupInput(input);
      const initialSettings = getAppSettings(database);
      if (initialSettings.setupCompleted || countUsers(database) > 0) {
        throw new ServiceError(409, "setup_already_completed", "Initial setup is already complete");
      }

      const timestamp = now().toISOString();
      const passwordHash = await hashSecret(parsed.owner.password);
      const pinHash = parsed.owner.pin ? await hashSecret(parsed.owner.pin) : null;
      const id = randomUUID();
      const row: UserRow = {
        id,
        username: parsed.owner.username,
        display_name: parsed.owner.displayName,
        role: "owner",
        password_hash: passwordHash,
        pin_hash: pinHash,
        active: 1,
        created_at: timestamp,
        updated_at: timestamp,
        last_login_at: null,
      };

      database.transaction(() => {
        if (getAppSettings(database).setupCompleted || countUsers(database) > 0) {
          throw new ServiceError(
            409,
            "setup_already_completed",
            "Initial setup is already complete",
          );
        }
        const nextSettings = applySettingsPatch(getAppSettings(database), {
          ...parsed.settings,
          setupCompleted: true,
        });
        insertUserRow(database, {
          id: row.id,
          username: row.username,
          displayName: row.display_name,
          role: row.role,
          passwordHash: row.password_hash,
          pinHash: row.pin_hash,
          active: true,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          lastLoginAt: null,
        });
        saveAppSettings(database, nextSettings);
        recordAuditEvent(database, {
          actor: { id: row.id, username: row.username, role: "owner" },
          action: "setup.completed",
          entityType: "store",
          entityId: "app",
          metadata: { storeName: nextSettings.storeName, ownerUsername: row.username },
          operationId: context.operationId,
          createdAt: timestamp,
        });
      })();

      return {
        settings: getAppSettings(database),
        user: toPublicUser(row),
      };
    },

    async login(input: unknown, context: AuthRequestContext = {}): Promise<SessionResponse> {
      const parsed = parseLoginInput(input);
      const row = getUserByUsername(database, parsed.username);
      const valid =
        row && row.active === 1 ? await verifySecret(parsed.password, row.password_hash) : false;

      if (!row || !valid) {
        recordAuditEvent(database, {
          action: "auth.login_failed",
          entityType: "user",
          metadata: { username: parsed.username },
          operationId: context.operationId,
          createdAt: now().toISOString(),
        });
        throw new ServiceError(401, "invalid_credentials", "Invalid username or password");
      }

      const requestTime = now();
      const session = issueSession(row, requestTime);
      recordAuditEvent(database, {
        actor: session.user,
        action: "auth.login",
        entityType: "user",
        entityId: row.id,
        metadata: { role: row.role },
        operationId: context.operationId,
        createdAt: requestTime.toISOString(),
      });
      return session;
    },

    async quickSwitch(input: unknown, context: AuthRequestContext = {}): Promise<SessionResponse> {
      const parsed = parseQuickSwitchInput(input);
      const row = getUserById(database, parsed.userId);
      const valid =
        row && row.active === 1 && row.pin_hash
          ? await verifySecret(parsed.pin, row.pin_hash)
          : false;

      if (!row || !valid) {
        recordAuditEvent(database, {
          action: "auth.quick_switch_failed",
          entityType: "user",
          entityId: parsed.userId,
          operationId: context.operationId,
          createdAt: now().toISOString(),
        });
        throw new ServiceError(401, "invalid_credentials", "Invalid user or PIN");
      }

      const requestTime = now();
      const session = issueSession(row, requestTime);
      recordAuditEvent(database, {
        actor: session.user,
        action: "auth.quick_switch",
        entityType: "user",
        entityId: row.id,
        metadata: { role: row.role },
        operationId: context.operationId,
        createdAt: requestTime.toISOString(),
      });
      return session;
    },

    listQuickSwitchUsers(): QuickSwitchUser[] {
      return listUserRows(database)
        .filter((row) => row.active === 1 && row.pin_hash !== null)
        .map((row) => ({ id: row.id, displayName: row.display_name, role: row.role }));
    },

    logout(session: AuthenticatedSession, context: AuthRequestContext = {}): void {
      const timestamp = now().toISOString();
      revokeSession(database, session.sessionId, timestamp);
      recordAuditEvent(database, {
        actor: session.user,
        action: "auth.logout",
        entityType: "user",
        entityId: session.user.id,
        metadata: { sessionId: session.sessionId },
        operationId: context.operationId,
        createdAt: timestamp,
      });
    },

    async setMasterPin(
      input: unknown,
      actor: PublicUser,
      context: AuthRequestContext = {},
    ): Promise<void> {
      const parsed = parsePinInput(input);
      const pinHash = await hashSecret(parsed.pin);
      const timestamp = now().toISOString();

      database.transaction(() => {
        setJsonSetting(database, MASTER_PIN_SETTING_KEY, pinHash, () => new Date(timestamp));
        recordAuditEvent(database, {
          actor,
          action: "auth.master_pin_set",
          entityType: "user",
          entityId: actor.id,
          operationId: context.operationId,
          createdAt: timestamp,
        });
      })();
    },

    async verifyMasterPin(
      input: unknown,
      actor: PublicUser,
      context: AuthRequestContext = {},
    ): Promise<true> {
      const parsed = parsePinInput(input);
      const stored = getJsonSetting(database, MASTER_PIN_SETTING_KEY);
      if (typeof stored !== "string" || stored.length === 0) {
        throw new ServiceError(409, "master_pin_not_set", "Master PIN has not been configured");
      }

      const valid = await verifySecret(parsed.pin, stored);
      const timestamp = now().toISOString();
      if (!valid) {
        recordAuditEvent(database, {
          actor,
          action: "auth.master_pin_verification_failed",
          entityType: "user",
          entityId: actor.id,
          operationId: context.operationId,
          createdAt: timestamp,
        });
        throw new ServiceError(401, "invalid_master_pin", "Master PIN is incorrect");
      }

      recordAuditEvent(database, {
        actor,
        action: "auth.master_pin_verified",
        entityType: "user",
        entityId: actor.id,
        operationId: context.operationId,
        createdAt: timestamp,
      });
      return true;
    },

    authenticateToken,
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
