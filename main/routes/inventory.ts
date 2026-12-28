import { Router, type Request, type Response } from "express";
import type { SqliteDatabase } from "../db/connection";
import { getAuthSession, requireAuth, requirePermission } from "../http/auth-middleware";
import { getOperationId } from "../http/operation-context";
import type { AuthService } from "../services/auth-service";
import type { InventoryMutationContext } from "../services/inventory/context";
import {
  createInventoryItem,
  deleteInventoryItem,
  getInventoryItem,
  listInventoryItems,
  listInventoryMovements,
  recordInventoryMovement,
  updateInventoryItem,
} from "../services/inventory/items-service";
import { listProductRecipes, replaceProductRecipe } from "../services/inventory/recipes-service";
import {
  createSupplier,
  deleteSupplier,
  listSuppliers,
  updateSupplier,
} from "../services/inventory/suppliers-service";

function routeParam(request: Request, name: string): string {
  const value = request.params[name];
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

function mutationContext(response: Response): InventoryMutationContext {
  const session = getAuthSession(response);
  return { actor: session.user, operationId: getOperationId(response) };
}

export function createInventoryRouter(database: SqliteDatabase, authService: AuthService): Router {
  const router = Router();
  const view = requirePermission("inventory.view");
  const manage = requirePermission("inventory.manage");
  router.use(requireAuth(authService));

  router.get("/suppliers", view, (request, response) => {
    response.json({ suppliers: listSuppliers(database, request.query) });
  });

  router.post("/suppliers", manage, (request, response) => {
    const supplier = createSupplier(database, request.body, mutationContext(response));
    response.status(201).json({ supplier });
  });

  router.patch("/suppliers/:id", manage, (request, response) => {
    const supplier = updateSupplier(
      database,
      routeParam(request, "id"),
      request.body,
      mutationContext(response),
    );
    response.json({ supplier });
  });

  router.delete("/suppliers/:id", manage, (request, response) => {
    deleteSupplier(database, routeParam(request, "id"), mutationContext(response));
    response.json({ ok: true });
  });

  router.get("/items", view, (request, response) => {
    response.json({ items: listInventoryItems(database, request.query) });
  });

  router.post("/items", manage, (request, response) => {
    const item = createInventoryItem(database, request.body, mutationContext(response));
    response.status(201).json({ item });
  });

  router.get("/items/:id", view, (request, response) => {
    response.json({ item: getInventoryItem(database, routeParam(request, "id")) });
  });

  router.patch("/items/:id", manage, (request, response) => {
    const item = updateInventoryItem(
      database,
      routeParam(request, "id"),
      request.body,
      mutationContext(response),
    );
    response.json({ item });
  });

  router.delete("/items/:id", manage, (request, response) => {
    deleteInventoryItem(database, routeParam(request, "id"), mutationContext(response));
    response.json({ ok: true });
  });

  router.post("/items/:id/movements", manage, (request, response) => {
    const result = recordInventoryMovement(
      database,
      routeParam(request, "id"),
      request.body,
      mutationContext(response),
    );
    response.status(201).json(result);
  });

  router.get("/movements", view, (request, response) => {
    response.json({ movements: listInventoryMovements(database, request.query) });
  });

  router.get("/recipes", view, (_request, response) => {
    response.json({ recipes: listProductRecipes(database) });
  });

  router.put("/recipes/:productId", manage, (request, response) => {
    const recipe = replaceProductRecipe(
      database,
      routeParam(request, "productId"),
      request.body,
      mutationContext(response),
    );
    response.json({ recipe });
  });

  return router;
}
