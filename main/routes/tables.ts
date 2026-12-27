import { Router, type Request, type Response } from "express";
import type { SqliteDatabase } from "../db/connection";
import { getAuthSession, requireAuth, requirePermission } from "../http/auth-middleware";
import { getOperationId } from "../http/operation-context";
import type { AuthService } from "../services/auth-service";
import {
  createFloor,
  createTable,
  deleteFloor,
  deleteTable,
  listFloors,
  listTables,
  updateFloor,
  updateTable,
  type TableMutationContext,
} from "../services/tables/tables-service";

function routeParam(request: Request, name: string): string {
  const value = request.params[name];
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

function mutationContext(response: Response): TableMutationContext {
  const session = getAuthSession(response);
  return { actor: session.user, operationId: getOperationId(response) };
}

export function createTablesRouter(database: SqliteDatabase, authService: AuthService): Router {
  const router = Router();
  const view = requirePermission("tables.view");
  const manage = requirePermission("tables.manage");
  router.use(requireAuth(authService));

  router.get("/floors", view, (_request, response) => {
    response.json({ floors: listFloors(database) });
  });

  router.post("/floors", manage, (request, response) => {
    const floor = createFloor(database, request.body, mutationContext(response));
    response.status(201).json({ floor });
  });

  router.patch("/floors/:id", manage, (request, response) => {
    const floor = updateFloor(
      database,
      routeParam(request, "id"),
      request.body,
      mutationContext(response),
    );
    response.json({ floor });
  });

  router.delete("/floors/:id", manage, (request, response) => {
    deleteFloor(database, routeParam(request, "id"), mutationContext(response));
    response.json({ ok: true });
  });

  router.get("/tables", view, (_request, response) => {
    response.json({ tables: listTables(database) });
  });

  router.post("/tables", manage, (request, response) => {
    const table = createTable(database, request.body, mutationContext(response));
    response.status(201).json({ table });
  });

  router.patch("/tables/:id", manage, (request, response) => {
    const table = updateTable(
      database,
      routeParam(request, "id"),
      request.body,
      mutationContext(response),
    );
    response.json({ table });
  });

  router.delete("/tables/:id", manage, (request, response) => {
    deleteTable(database, routeParam(request, "id"), mutationContext(response));
    response.json({ ok: true });
  });

  return router;
}
