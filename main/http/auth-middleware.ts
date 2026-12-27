import type { RequestHandler, Response } from "express";
import { hasPermission, type Permission } from "../../shared/permissions";
import type { AuthService, AuthenticatedSession } from "../services/auth-service";
import { sendApiError } from "./errors";
import { getOperationId } from "./operation-context";

function readBearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

export function getAuthSession(response: Response): AuthenticatedSession {
  const value: unknown = response.locals.auth;
  if (!value || typeof value !== "object") {
    throw new Error("Authentication middleware did not run for this route");
  }
  return value as AuthenticatedSession;
}

export function requireAuth(authService: AuthService): RequestHandler {
  return (request, response, next) => {
    const token = readBearerToken(request.headers.authorization);
    const operationId = getOperationId(response);
    if (!token) {
      sendApiError(response, 401, "unauthenticated", "Authentication required", { operationId });
      return;
    }

    const session = authService.authenticateToken(token);
    if (!session) {
      sendApiError(response, 401, "invalid_session", "Session is invalid or expired", {
        operationId,
      });
      return;
    }

    response.locals.auth = session;
    next();
  };
}

export function requirePermission(permission: Permission): RequestHandler {
  return (_request, response, next) => {
    const value: unknown = response.locals.auth;
    if (!value || typeof value !== "object") {
      sendApiError(response, 401, "unauthenticated", "Authentication required", {
        operationId: getOperationId(response),
      });
      return;
    }

    const session = value as AuthenticatedSession;
    if (!hasPermission(session.user.role, permission)) {
      sendApiError(
        response,
        403,
        "forbidden",
        "You do not have permission to perform this action",
        { operationId: getOperationId(response) },
      );
      return;
    }
    next();
  };
}
