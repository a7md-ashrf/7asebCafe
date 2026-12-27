import { Router } from "express";
import type { SqliteDatabase } from "../db/connection";
import { requireAuth } from "../http/auth-middleware";
import type { AuthService } from "../services/auth-service";
import { getAppSettings } from "../services/settings-service";

export function createStoreRouter(database: SqliteDatabase, authService: AuthService): Router {
  const router = Router();
  router.use(requireAuth(authService));

  router.get("/profile", (_request, response) => {
    const settings = getAppSettings(database);
    response.json({
      profile: {
        storeName: settings.storeName,
        currency: settings.currency,
        locale: settings.locale,
        timezone: settings.timezone,
        taxEnabled: settings.taxEnabled,
        taxRate: settings.taxRate,
      },
    });
  });

  return router;
}
