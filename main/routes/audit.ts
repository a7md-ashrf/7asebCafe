import { Router, type Request } from "express";
import { ValidationError, type ValidationIssue } from "../../shared/errors";
import { requireAuth, requirePermission } from "../http/auth-middleware";
import type { SqliteDatabase } from "../db/connection";
import type { AuthService } from "../services/auth-service";
import { listAuditEvents } from "../services/audit-log";

interface AuditQuery {
  limit: number;
  beforeId?: number;
}

function parsePositiveInteger(
  value: unknown,
  field: string,
  min: number,
  max: number,
  issues: ValidationIssue[],
): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    issues.push({ field, message: "Must be a positive integer" });
    return undefined;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    issues.push({ field, message: `Must be between ${min} and ${max}` });
    return undefined;
  }
  return parsed;
}

function parseAuditQuery(request: Request): AuditQuery {
  const issues: ValidationIssue[] = [];
  const limit = parsePositiveInteger(request.query.limit, "limit", 1, 200, issues);
  const beforeId = parsePositiveInteger(
    request.query.beforeId,
    "beforeId",
    1,
    Number.MAX_SAFE_INTEGER,
    issues,
  );
  if (issues.length > 0) throw new ValidationError(issues);
  return { limit: limit ?? 50, ...(beforeId !== undefined ? { beforeId } : {}) };
}

export function createAuditRouter(database: SqliteDatabase, authService: AuthService): Router {
  const router = Router();
  router.use(requireAuth(authService));

  router.get("/", requirePermission("audit.view"), (request, response) => {
    const query = parseAuditQuery(request);
    response.json({ events: listAuditEvents(database, query) });
  });

  return router;
}
