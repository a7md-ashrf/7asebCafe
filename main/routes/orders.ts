import { Router, type Request, type Response } from "express";
import type { SqliteDatabase } from "../db/connection";
import { getAuthSession, requireAuth, requirePermission } from "../http/auth-middleware";
import { getOperationId } from "../http/operation-context";
import type { AuthService } from "../services/auth-service";
import {
  addOrderItem,
  cancelOrder,
  createOrder,
  getOrder,
  holdOrder,
  listOrders,
  removeOrderItem,
  resumeOrder,
  updateOrder,
  updateOrderItem,
  type OrderMutationContext,
} from "../services/orders/order-service";
import { completeOrder, recordOrderPayment, refundOrder } from "../services/orders/payment-service";
import { applyOrderCoupon, removeOrderCoupon } from "../services/coupons/coupon-service";

function routeParam(request: Request, name: string): string {
  const value = request.params[name];
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

function mutationContext(response: Response): OrderMutationContext {
  const session = getAuthSession(response);
  return { actor: session.user, operationId: getOperationId(response) };
}

export function createOrdersRouter(database: SqliteDatabase, authService: AuthService): Router {
  const router = Router();
  const view = requirePermission("orders.view");
  const manage = requirePermission("orders.manage");
  router.use(requireAuth(authService));

  router.get("/", view, (request, response) => {
    response.json({ orders: listOrders(database, request.query) });
  });

  router.post("/", manage, (request, response) => {
    const order = createOrder(database, request.body, mutationContext(response));
    response.status(201).json({ order });
  });

  router.get("/:id", view, (request, response) => {
    response.json({ order: getOrder(database, routeParam(request, "id")) });
  });

  router.patch("/:id", manage, (request, response) => {
    const order = updateOrder(
      database,
      routeParam(request, "id"),
      request.body,
      mutationContext(response),
    );
    response.json({ order });
  });

  router.post("/:id/hold", manage, (request, response) => {
    const order = holdOrder(database, routeParam(request, "id"), mutationContext(response));
    response.json({ order });
  });

  router.post("/:id/resume", manage, (request, response) => {
    const order = resumeOrder(database, routeParam(request, "id"), mutationContext(response));
    response.json({ order });
  });

  router.post("/:id/cancel", manage, (request, response) => {
    const order = cancelOrder(
      database,
      routeParam(request, "id"),
      request.body ?? {},
      mutationContext(response),
    );
    response.json({ order });
  });

  router.post("/:id/payments", manage, (request, response) => {
    const order = recordOrderPayment(
      database,
      routeParam(request, "id"),
      request.body,
      mutationContext(response),
    );
    response.status(201).json({ order });
  });

  router.post("/:id/complete", manage, (request, response) => {
    const order = completeOrder(database, routeParam(request, "id"), mutationContext(response));
    response.json({ order });
  });

  router.post("/:id/refunds", manage, (request, response) => {
    const order = refundOrder(
      database,
      routeParam(request, "id"),
      request.body,
      mutationContext(response),
    );
    response.status(201).json({ order });
  });

  router.post("/:id/coupon", manage, (request, response) => {
    const order = applyOrderCoupon(
      database,
      routeParam(request, "id"),
      request.body,
      mutationContext(response),
    );
    response.json({ order });
  });

  router.delete("/:id/coupon", manage, (request, response) => {
    const order = removeOrderCoupon(database, routeParam(request, "id"), mutationContext(response));
    response.json({ order });
  });

  router.post("/:id/items", manage, (request, response) => {
    const order = addOrderItem(
      database,
      routeParam(request, "id"),
      request.body,
      mutationContext(response),
    );
    response.status(201).json({ order });
  });

  router.patch("/:id/items/:itemId", manage, (request, response) => {
    const order = updateOrderItem(
      database,
      routeParam(request, "id"),
      routeParam(request, "itemId"),
      request.body,
      mutationContext(response),
    );
    response.json({ order });
  });

  router.delete("/:id/items/:itemId", manage, (request, response) => {
    const order = removeOrderItem(
      database,
      routeParam(request, "id"),
      routeParam(request, "itemId"),
      mutationContext(response),
    );
    response.json({ order });
  });

  return router;
}
