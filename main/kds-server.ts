import type { Express } from "express";
import { DEFAULT_PORTS, resolvePort } from "../shared/ports";
import type { SqliteDatabase } from "./db/connection";
import { startHttpServer, type RunningServer } from "./http/running-server";
import { assertStaticEntry, createServiceApp } from "./http/service-app";
import { createAuthRouter } from "./routes/auth";
import { createKitchenRouter } from "./routes/kitchen";
import { createStoreRouter } from "./routes/store";
import { createAuthService } from "./services/auth-service";

export interface KdsServerOptions {
  staticDir: string;
  version?: string;
  port?: number;
  database: SqliteDatabase;
  jwtSecret: string;
}

export function createKdsApp(options: KdsServerOptions): Express {
  const authService = createAuthService({
    database: options.database,
    jwtSecret: options.jwtSecret,
  });

  return createServiceApp({
    service: "kds",
    staticDir: options.staticDir,
    version: options.version,
    registerApiRoutes(app) {
      app.use("/api/auth", createAuthRouter(authService));
      app.use("/api/kitchen", createKitchenRouter(options.database, authService));
      app.use("/api/store", createStoreRouter(options.database, authService));
    },
  });
}

export async function startKdsServer(options: KdsServerOptions): Promise<RunningServer> {
  assertStaticEntry({ service: "kds", staticDir: options.staticDir });
  const app = createKdsApp(options);
  const port = options.port ?? resolvePort(process.env.KDS_PORT, DEFAULT_PORTS.kds);
  return startHttpServer(app, port);
}
