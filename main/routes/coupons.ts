import { Router, type Request, type Response } from "express";
import type { SqliteDatabase } from "../db/connection";
import { getAuthSession, requireAuth, requirePermission } from "../http/auth-middleware";
import { getOperationId } from "../http/operation-context";
import type { AuthService } from "../services/auth-service";
import {
  createCoupon,
  deleteCoupon,
  listCoupons,
  updateCoupon,
  type CouponMutationContext,
} from "../services/coupons/coupon-service";

function routeParam(request: Request, name: string): string {
  const value = request.params[name];
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

function mutationContext(response: Response): CouponMutationContext {
  const session = getAuthSession(response);
  return { actor: session.user, operationId: getOperationId(response) };
}

export function createCouponsRouter(database: SqliteDatabase, authService: AuthService): Router {
  const router = Router();
  const view = requirePermission("customers.view");
  const manage = requirePermission("coupons.manage");
  router.use(requireAuth(authService));

  router.get("/", view, (_request, response) => {
    response.json({ coupons: listCoupons(database) });
  });

  router.post("/", manage, (request, response) => {
    const coupon = createCoupon(database, request.body, mutationContext(response));
    response.status(201).json({ coupon });
  });

  router.put("/:id", manage, (request, response) => {
    const coupon = updateCoupon(
      database,
      routeParam(request, "id"),
      request.body,
      mutationContext(response),
    );
    response.json({ coupon });
  });

  router.delete("/:id", manage, (request, response) => {
    deleteCoupon(database, routeParam(request, "id"), mutationContext(response));
    response.json({ ok: true });
  });

  return router;
}
