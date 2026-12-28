import { Router } from "express";
import type { SqliteDatabase } from "../db/connection";
import { requireAuth, requirePermission } from "../http/auth-middleware";
import type { AuthService } from "../services/auth-service";
import { exportSalesReport, getSalesReport } from "../services/reports/sales-report-service";

export function createReportsRouter(database: SqliteDatabase, authService: AuthService): Router {
  const router = Router();
  const view = requirePermission("reports.view");
  router.use(requireAuth(authService));

  router.get("/sales", view, (request, response) => {
    response.json({ report: getSalesReport(database, request.query) });
  });

  router.get("/sales/export", view, (request, response) => {
    response.json(exportSalesReport(database, request.query));
  });

  return router;
}
