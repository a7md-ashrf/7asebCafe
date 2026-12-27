import { Router } from "express";
import { permissionsForRole } from "../../shared/permissions";
import { asyncHandler } from "../http/async-handler";
import { getAuthSession, requireAuth, requirePermission } from "../http/auth-middleware";
import { getOperationId } from "../http/operation-context";
import { createApiRateLimiter } from "../http/rate-limit";
import type { AuthService } from "../services/auth-service";

export function createAuthRouter(authService: AuthService): Router {
  const router = Router();
  const sensitiveLimiter = createApiRateLimiter({ windowMs: 60_000, limit: 30 });

  router.get("/status", (_request, response) => {
    response.json(authService.getStatus());
  });

  router.post(
    "/setup",
    asyncHandler(async (request, response) => {
      const result = await authService.setup(request.body, {
        operationId: getOperationId(response),
      });
      response.status(201).json(result);
    }),
  );

  router.post(
    "/login",
    sensitiveLimiter,
    asyncHandler(async (request, response) => {
      const session = await authService.login(request.body, {
        operationId: getOperationId(response),
      });
      response.json(session);
    }),
  );

  router.get("/quick-switch/users", (_request, response) => {
    response.json({ users: authService.listQuickSwitchUsers() });
  });

  router.post(
    "/quick-switch",
    sensitiveLimiter,
    asyncHandler(async (request, response) => {
      const session = await authService.quickSwitch(request.body, {
        operationId: getOperationId(response),
      });
      response.json(session);
    }),
  );

  router.post("/logout", requireAuth(authService), (_request, response) => {
    authService.logout(getAuthSession(response), { operationId: getOperationId(response) });
    response.json({ ok: true });
  });

  router.get("/me", requireAuth(authService), (_request, response) => {
    const session = getAuthSession(response);
    response.json({
      user: session.user,
      permissions: permissionsForRole(session.user.role),
      session: { expiresAt: session.expiresAt },
    });
  });

  router.put(
    "/master-pin",
    requireAuth(authService),
    requirePermission("masterPin.manage"),
    asyncHandler(async (request, response) => {
      const session = getAuthSession(response);
      await authService.setMasterPin(request.body, session.user, {
        operationId: getOperationId(response),
      });
      response.json({ ok: true });
    }),
  );

  router.post(
    "/master-pin/verify",
    requireAuth(authService),
    sensitiveLimiter,
    asyncHandler(async (request, response) => {
      const session = getAuthSession(response);
      await authService.verifyMasterPin(request.body, session.user, {
        operationId: getOperationId(response),
      });
      response.json({ ok: true });
    }),
  );

  return router;
}
