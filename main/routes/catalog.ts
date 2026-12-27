import { Router, type Request, type Response } from "express";
import { parseAddonGroupIdsInput, parseProductListQuery } from "../../shared/catalog";
import { parseCsvBody } from "../../shared/csv";
import type { SqliteDatabase } from "../db/connection";
import { asyncHandler } from "../http/async-handler";
import { getAuthSession, requireAuth, requirePermission } from "../http/auth-middleware";
import { getOperationId } from "../http/operation-context";
import {
  createAddon,
  createAddonGroup,
  deleteAddon,
  deleteAddonGroup,
  listAddonGroups,
  updateAddon,
  updateAddonGroup,
} from "../services/catalog/addon-groups-service";
import {
  exportAddonGroupsCsv,
  exportCategoriesCsv,
  exportProductsCsv,
  importAddonGroupsCsv,
  importCategoriesCsv,
  importProductsCsv,
} from "../services/catalog/catalog-csv-service";
import {
  createCategory,
  deleteCategory,
  listCategories,
  updateCategory,
} from "../services/catalog/categories-service";
import type { CatalogMutationContext } from "../services/catalog/context";
import {
  createProduct,
  createVariant,
  deleteProduct,
  deleteVariant,
  getProductById,
  listProducts,
  removeProductImage,
  setProductAddonGroups,
  setProductImage,
  updateProduct,
  updateVariant,
} from "../services/catalog/products-service";
import { ServiceError } from "../services/service-error";
import type { AuthService } from "../services/auth-service";

function routeParam(request: Request, name: string): string {
  const value = request.params[name];
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

function mutationContext(response: Response): CatalogMutationContext {
  const session = getAuthSession(response);
  return { actor: session.user, operationId: getOperationId(response) };
}

function requireProduct(database: SqliteDatabase, productId: string) {
  const product = getProductById(database, productId);
  if (!product) throw new ServiceError(404, "product_not_found", "Product not found");
  return product;
}

export function createCatalogRouter(
  database: SqliteDatabase,
  authService: AuthService,
  mediaDir: string,
): Router {
  const router = Router();
  const view = requirePermission("catalog.view");
  const manage = requirePermission("catalog.manage");
  router.use(requireAuth(authService));

  // Categories
  router.get("/categories", view, (_request, response) => {
    response.json({ categories: listCategories(database) });
  });
  router.get("/categories/export", view, (_request, response) => {
    response.json({ fileName: "categories.csv", csv: exportCategoriesCsv(database) });
  });
  router.post("/categories/import", manage, (request, response) => {
    const result = importCategoriesCsv(
      database,
      parseCsvBody(request.body),
      mutationContext(response),
    );
    response.json({ result });
  });
  router.post("/categories", manage, (request, response) => {
    const category = createCategory(database, request.body, mutationContext(response));
    response.status(201).json({ category });
  });
  router.patch("/categories/:id", manage, (request, response) => {
    const category = updateCategory(
      database,
      routeParam(request, "id"),
      request.body,
      mutationContext(response),
    );
    response.json({ category });
  });
  router.delete("/categories/:id", manage, (request, response) => {
    deleteCategory(database, routeParam(request, "id"), mutationContext(response));
    response.json({ ok: true });
  });

  // Add-on groups and add-ons
  router.get("/addon-groups", view, (_request, response) => {
    response.json({ groups: listAddonGroups(database) });
  });
  router.get("/addon-groups/export", view, (_request, response) => {
    response.json({ fileName: "addon-groups.csv", csv: exportAddonGroupsCsv(database) });
  });
  router.post("/addon-groups/import", manage, (request, response) => {
    const result = importAddonGroupsCsv(
      database,
      parseCsvBody(request.body),
      mutationContext(response),
    );
    response.json({ result });
  });
  router.post("/addon-groups", manage, (request, response) => {
    const group = createAddonGroup(database, request.body, mutationContext(response));
    response.status(201).json({ group });
  });
  router.patch("/addon-groups/:id", manage, (request, response) => {
    const group = updateAddonGroup(
      database,
      routeParam(request, "id"),
      request.body,
      mutationContext(response),
    );
    response.json({ group });
  });
  router.delete("/addon-groups/:id", manage, (request, response) => {
    deleteAddonGroup(database, routeParam(request, "id"), mutationContext(response));
    response.json({ ok: true });
  });
  router.post("/addon-groups/:id/addons", manage, (request, response) => {
    const addon = createAddon(
      database,
      routeParam(request, "id"),
      request.body,
      mutationContext(response),
    );
    response.status(201).json({ addon });
  });
  router.patch("/addon-groups/:groupId/addons/:addonId", manage, (request, response) => {
    const addon = updateAddon(
      database,
      routeParam(request, "groupId"),
      routeParam(request, "addonId"),
      request.body,
      mutationContext(response),
    );
    response.json({ addon });
  });
  router.delete("/addon-groups/:groupId/addons/:addonId", manage, (request, response) => {
    deleteAddon(
      database,
      routeParam(request, "groupId"),
      routeParam(request, "addonId"),
      mutationContext(response),
    );
    response.json({ ok: true });
  });

  // Products and variants
  router.get("/products", view, (request, response) => {
    const query = parseProductListQuery(request.query);
    response.json({ products: listProducts(database, query) });
  });
  router.get("/products/export", view, (_request, response) => {
    response.json({ fileName: "products.csv", csv: exportProductsCsv(database) });
  });
  router.post("/products/import", manage, (request, response) => {
    const result = importProductsCsv(
      database,
      parseCsvBody(request.body),
      mutationContext(response),
    );
    response.json({ result });
  });
  router.post("/products", manage, (request, response) => {
    const product = createProduct(database, request.body, mutationContext(response));
    response.status(201).json({ product });
  });
  router.get("/products/:id", view, (request, response) => {
    response.json({ product: requireProduct(database, routeParam(request, "id")) });
  });
  router.patch("/products/:id", manage, (request, response) => {
    const product = updateProduct(
      database,
      routeParam(request, "id"),
      request.body,
      mutationContext(response),
    );
    response.json({ product });
  });
  router.delete("/products/:id", manage, (request, response) => {
    deleteProduct(database, mediaDir, routeParam(request, "id"), mutationContext(response));
    response.json({ ok: true });
  });
  router.post("/products/:id/variants", manage, (request, response) => {
    const variant = createVariant(
      database,
      routeParam(request, "id"),
      request.body,
      mutationContext(response),
    );
    response.status(201).json({ variant });
  });
  router.patch("/products/:productId/variants/:variantId", manage, (request, response) => {
    const variant = updateVariant(
      database,
      routeParam(request, "productId"),
      routeParam(request, "variantId"),
      request.body,
      mutationContext(response),
    );
    response.json({ variant });
  });
  router.delete("/products/:productId/variants/:variantId", manage, (request, response) => {
    deleteVariant(
      database,
      routeParam(request, "productId"),
      routeParam(request, "variantId"),
      mutationContext(response),
    );
    response.json({ ok: true });
  });
  router.put("/products/:id/addon-groups", manage, (request, response) => {
    const parsed = parseAddonGroupIdsInput(request.body);
    const product = setProductAddonGroups(
      database,
      routeParam(request, "id"),
      parsed,
      mutationContext(response),
    );
    response.json({ product });
  });
  router.put(
    "/products/:id/image",
    manage,
    asyncHandler(async (request, response) => {
      const product = await setProductImage(
        database,
        mediaDir,
        routeParam(request, "id"),
        request.body,
        mutationContext(response),
      );
      response.json({ product });
    }),
  );
  router.delete("/products/:id/image", manage, (request, response) => {
    const product = removeProductImage(
      database,
      mediaDir,
      routeParam(request, "id"),
      mutationContext(response),
    );
    response.json({ product });
  });

  return router;
}
