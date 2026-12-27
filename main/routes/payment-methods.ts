import { Router, type Request, type Response } from "express";
import type { SqliteDatabase } from "../db/connection";
import { getAuthSession, requireAuth, requirePermission } from "../http/auth-middleware";
import { getOperationId } from "../http/operation-context";
import type { AuthService } from "../services/auth-service";
import {
  createPaymentMethod,
  deletePaymentMethod,
  listPaymentMethods,
  updatePaymentMethod,
  type PaymentMethodMutationContext,
} from "../services/payments/payment-methods-service";

function routeParam(request: Request, name: string): string {
  const value = request.params[name];
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

function mutationContext(response: Response): PaymentMethodMutationContext {
  const session = getAuthSession(response);
  return { actor: session.user, operationId: getOperationId(response) };
}

export function createPaymentMethodsRouter(
  database: SqliteDatabase,
  authService: AuthService,
): Router {
  const router = Router();
  const view = requirePermission("orders.view");
  const manage = requirePermission("settings.manage");
  router.use(requireAuth(authService));

  router.get("/", view, (_request, response) => {
    response.json({ methods: listPaymentMethods(database) });
  });

  router.post("/", manage, (request, response) => {
    const method = createPaymentMethod(database, request.body, mutationContext(response));
    response.status(201).json({ method });
  });

  router.patch("/:id", manage, (request, response) => {
    const method = updatePaymentMethod(
      database,
      routeParam(request, "id"),
      request.body,
      mutationContext(response),
    );
    response.json({ method });
  });

  router.delete("/:id", manage, (request, response) => {
    deletePaymentMethod(database, routeParam(request, "id"), mutationContext(response));
    response.json({ ok: true });
  });

  return router;
}
