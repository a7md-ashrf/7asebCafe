import type { Express } from "express";
import { DEFAULT_PORTS, resolvePort } from "../shared/ports";
import type { SqliteDatabase } from "./db/connection";
import { startHttpServer, type RunningServer } from "./http/running-server";
import { assertStaticEntry, createServiceApp } from "./http/service-app";
import { createAuditRouter } from "./routes/audit";
import { createAuthRouter } from "./routes/auth";
import { createCatalogRouter } from "./routes/catalog";
import { createCouponsRouter } from "./routes/coupons";
import { createCustomersRouter } from "./routes/customers";
import { createInventoryRouter } from "./routes/inventory";
import { createKitchenRouter } from "./routes/kitchen";
import { createOrdersRouter } from "./routes/orders";
import { createPaymentMethodsRouter } from "./routes/payment-methods";
import { createReportsRouter } from "./routes/reports";
import { createSettingsRouter } from "./routes/settings";
import { createStoreRouter } from "./routes/store";
import { createTablesRouter } from "./routes/tables";
import { createUsersRouter } from "./routes/users";
import { createAuthService } from "./services/auth-service";

export interface PosServerOptions {
  staticDir: string;
  mediaDir: string;
  version?: string;
  port?: number;
  database: SqliteDatabase;
  jwtSecret: string;
}

export function createPosApp(options: PosServerOptions): Express {
  const authService = createAuthService({
    database: options.database,
    jwtSecret: options.jwtSecret,
  });

  return createServiceApp({
    service: "pos",
    staticDir: options.staticDir,
    mediaDir: options.mediaDir,
    version: options.version,
    registerApiRoutes(app) {
      app.use("/api/auth", createAuthRouter(authService));
      app.use("/api/users", createUsersRouter(options.database, authService));
      app.use("/api/audit", createAuditRouter(options.database, authService));
      app.use("/api/settings", createSettingsRouter(options.database, authService));
      app.use("/api/orders", createOrdersRouter(options.database, authService));
      app.use("/api/customers", createCustomersRouter(options.database, authService));
      app.use("/api/inventory", createInventoryRouter(options.database, authService));
      app.use("/api/coupons", createCouponsRouter(options.database, authService));
      app.use("/api/tables", createTablesRouter(options.database, authService));
      app.use("/api/kitchen", createKitchenRouter(options.database, authService));
      app.use("/api/payment-methods", createPaymentMethodsRouter(options.database, authService));
      app.use("/api/reports", createReportsRouter(options.database, authService));
      app.use("/api/store", createStoreRouter(options.database, authService));
      app.use("/api/catalog", createCatalogRouter(options.database, authService, options.mediaDir));
    },
  });
}

export async function startPosServer(options: PosServerOptions): Promise<RunningServer> {
  assertStaticEntry({ service: "pos", staticDir: options.staticDir });
  const app = createPosApp(options);
  const port = options.port ?? resolvePort(process.env.PORT, DEFAULT_PORTS.pos);
  return startHttpServer(app, port);
}
