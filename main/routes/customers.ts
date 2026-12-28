import { Router, type Request, type Response } from "express";
import type { SqliteDatabase } from "../db/connection";
import { getAuthSession, requireAuth, requirePermission } from "../http/auth-middleware";
import { getOperationId } from "../http/operation-context";
import type { AuthService } from "../services/auth-service";
import {
  createCustomer,
  deleteCustomer,
  getCustomerDetail,
  listCustomers,
  updateCustomer,
  type CustomerMutationContext,
} from "../services/customers/customers-service";
import { adjustCustomerLoyalty } from "../services/customers/loyalty-service";

function routeParam(request: Request, name: string): string {
  const value = request.params[name];
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

function mutationContext(response: Response): CustomerMutationContext {
  const session = getAuthSession(response);
  return { actor: session.user, operationId: getOperationId(response) };
}

export function createCustomersRouter(database: SqliteDatabase, authService: AuthService): Router {
  const router = Router();
  const view = requirePermission("customers.view");
  const manage = requirePermission("customers.manage");
  router.use(requireAuth(authService));

  router.get("/", view, (request, response) => {
    response.json({ customers: listCustomers(database, request.query) });
  });

  router.post("/", manage, (request, response) => {
    const customer = createCustomer(database, request.body, mutationContext(response));
    response.status(201).json({ customer });
  });

  router.get("/:id", view, (request, response) => {
    response.json({ customer: getCustomerDetail(database, routeParam(request, "id")) });
  });

  router.patch("/:id", manage, (request, response) => {
    const customer = updateCustomer(
      database,
      routeParam(request, "id"),
      request.body,
      mutationContext(response),
    );
    response.json({ customer });
  });

  router.delete("/:id", manage, (request, response) => {
    deleteCustomer(database, routeParam(request, "id"), mutationContext(response));
    response.json({ ok: true });
  });

  router.post("/:id/loyalty", manage, (request, response) => {
    const customerId = routeParam(request, "id");
    adjustCustomerLoyalty(database, customerId, request.body, mutationContext(response));
    response.json({ customer: getCustomerDetail(database, customerId) });
  });

  return router;
}
