import { Router, type Request } from "express";
import { getAuthSession, requireAuth, requirePermission } from "../http/auth-middleware";
import { getOperationId } from "../http/operation-context";
import type { SqliteDatabase } from "../db/connection";
import type { AuthService } from "../services/auth-service";
import { recordAuditEvent } from "../services/audit-log";
import { getAppSettings, updateAppSettings } from "../services/settings-service";

function changedSettingKeys(body: unknown): string[] {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return [];
  return Object.keys(body);
}

export function createSettingsRouter(database: SqliteDatabase, authService: AuthService): Router {
  const router = Router();
  router.use(requireAuth(authService));

  router.get("/", requirePermission("settings.view"), (_request, response) => {
    response.json({ settings: getAppSettings(database) });
  });

  router.patch("/", requirePermission("settings.manage"), (request: Request, response) => {
    const auth = getAuthSession(response);
    const settings = database.transaction(() => {
      const next = updateAppSettings(database, request.body);
      recordAuditEvent(database, {
        actor: auth.user,
        action: "settings.updated",
        entityType: "settings",
        entityId: "app",
        metadata: { changed: changedSettingKeys(request.body) },
        operationId: getOperationId(response),
      });
      return next;
    })();
    response.json({ settings });
  });

  return router;
}
