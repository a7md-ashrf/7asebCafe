import { Router } from "express";
import { asyncHandler } from "../http/async-handler";
import { getAuthSession, requireAuth, requirePermission } from "../http/auth-middleware";
import { getOperationId } from "../http/operation-context";
import type { SqliteDatabase } from "../db/connection";
import type { AuthService } from "../services/auth-service";
import { createUser, listUsers, updateUser } from "../services/users-service";

export function createUsersRouter(database: SqliteDatabase, authService: AuthService): Router {
  const router = Router();
  router.use(requireAuth(authService));

  router.get("/", requirePermission("staff.view"), (_request, response) => {
    response.json({ users: listUsers(database) });
  });

  router.post(
    "/",
    requirePermission("staff.manage"),
    asyncHandler(async (request, response) => {
      const actor = getAuthSession(response).user;
      const user = await createUser(database, request.body, {
        actor,
        operationId: getOperationId(response),
      });
      response.status(201).json({ user });
    }),
  );

  router.patch(
    "/:id",
    requirePermission("staff.manage"),
    asyncHandler(async (request, response) => {
      const actor = getAuthSession(response).user;
      const userId = Array.isArray(request.params.id)
        ? (request.params.id[0] ?? "")
        : request.params.id;
      const user = await updateUser(database, userId, request.body, {
        actor,
        operationId: getOperationId(response),
      });
      response.json({ user });
    }),
  );

  return router;
}
