import { Router, type Request, type Response } from "express";
import type { SqliteDatabase } from "../db/connection";
import { getAuthSession, requireAuth, requirePermission } from "../http/auth-middleware";
import { getOperationId } from "../http/operation-context";
import type { AuthService } from "../services/auth-service";
import {
  listKitchenTickets,
  updateKitchenTicketItems,
  type KitchenMutationContext,
} from "../services/kitchen/kitchen-service";

function routeParam(request: Request, name: string): string {
  const value = request.params[name];
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

function mutationContext(response: Response): KitchenMutationContext {
  const session = getAuthSession(response);
  return { actor: session.user, operationId: getOperationId(response) };
}

export function createKitchenRouter(database: SqliteDatabase, authService: AuthService): Router {
  const router = Router();
  const view = requirePermission("kitchen.view");
  const manage = requirePermission("kitchen.manage");
  router.use(requireAuth(authService));

  router.get("/tickets", view, (_request, response) => {
    response.json({ tickets: listKitchenTickets(database) });
  });

  router.patch("/tickets/:orderId/items", manage, (request, response) => {
    const ticket = updateKitchenTicketItems(
      database,
      routeParam(request, "orderId"),
      request.body,
      mutationContext(response),
    );
    response.json({ ticket });
  });

  return router;
}
