import type { Express } from "express";
import { DEFAULT_PORTS, resolvePort } from "../shared/ports";
import type { SqliteDatabase } from "./db/connection";
import { startHttpServer, type RunningServer } from "./http/running-server";
import { assertStaticEntry, createServiceApp } from "./http/service-app";
import { createAuthRouter } from "./routes/auth";
import { createCatalogRouter } from "./routes/catalog";
import { createCustomersRouter } from "./routes/customers";
import { createOrdersRouter } from "./routes/orders";
import { createStoreRouter } from "./routes/store";
import { createTablesRouter } from "./routes/tables";
import { createAuthService } from "./services/auth-service";

export interface ServerAppOptions {
  staticDir: string;
  mediaDir: string;
  version?: string;
  port?: number;
  database: SqliteDatabase;
  jwtSecret: string;
}

export function createServerApp(options: ServerAppOptions): Express {
  const authService = createAuthService({
    database: options.database,
    jwtSecret: options.jwtSecret,
  });

  return createServiceApp({
    service: "server-app",
    staticDir: options.staticDir,
    mediaDir: options.mediaDir,
    version: options.version,
    registerApiRoutes(app) {
      app.use("/api/auth", createAuthRouter(authService));
      app.use("/api/tables", createTablesRouter(options.database, authService));
      app.use("/api/orders", createOrdersRouter(options.database, authService));
      app.use("/api/customers", createCustomersRouter(options.database, authService));
      app.use("/api/store", createStoreRouter(options.database, authService));
      app.use("/api/catalog", createCatalogRouter(options.database, authService, options.mediaDir));
    },
  });
}

export async function startServerApp(options: ServerAppOptions): Promise<RunningServer> {
  assertStaticEntry({ service: "server-app", staticDir: options.staticDir });
  const app = createServerApp(options);
  const port = options.port ?? resolvePort(process.env.SERVER_APP_PORT, DEFAULT_PORTS.serverApp);
  return startHttpServer(app, port);
}
