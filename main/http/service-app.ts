import express, { type Express, type NextFunction, type Request, type Response } from "express";
import fs from "node:fs";
import path from "node:path";
import { CONTENT_SECURITY_POLICY } from "../../shared/security-policy";
import { createLogger, type Logger } from "../logging/logger";
import { createErrorHandler, sendApiError } from "./errors";
import { getOperationId, operationContext } from "./operation-context";
import { createApiRateLimiter, type ApiRateLimitOptions } from "./rate-limit";

export type ServiceId = "pos" | "kds" | "server-app";

interface ServiceDefinition {
  name: string;
  entryFile: string;
  homePath: string | null;
}

const SERVICES: Record<ServiceId, ServiceDefinition> = {
  pos: { name: "7aseb POS", entryFile: "index.html", homePath: null },
  kds: { name: "7aseb KDS", entryFile: "kds/index.html", homePath: "/kds/" },
  "server-app": {
    name: "7aseb Server App",
    entryFile: "server/index.html",
    homePath: "/server/",
  },
};

const SECURITY_HEADERS: ReadonlyArray<readonly [string, string]> = [
  ["Content-Security-Policy", CONTENT_SECURITY_POLICY],
  ["X-Content-Type-Options", "nosniff"],
  ["Referrer-Policy", "no-referrer"],
  ["X-Frame-Options", "DENY"],
];

export interface ServiceAppOptions {
  service: ServiceId;
  staticDir: string;
  version?: string;
  mediaDir?: string;
  registerApiRoutes?: (app: Express) => void;
  rateLimit?: ApiRateLimitOptions | false;
  logger?: Logger;
}

export function assertStaticEntry(options: ServiceAppOptions): void {
  const entry = path.join(options.staticDir, SERVICES[options.service].entryFile);
  if (!fs.existsSync(entry)) {
    throw new Error(
      `Frontend static export is missing (${entry}). Run "npm run build:frontend" first.`,
    );
  }
}

function applySecurityHeaders(_req: Request, res: Response, next: NextFunction): void {
  for (const [name, value] of SECURITY_HEADERS) res.setHeader(name, value);
  next();
}

function registerApiRoutes(app: Express, options: ServiceAppOptions): void {
  const definition = SERVICES[options.service];

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({
      status: "ok",
      service: options.service,
      name: definition.name,
      version: options.version ?? "0.0.0",
    });
  });

  options.registerApiRoutes?.(app);

  app.use("/api", (_req: Request, res: Response) => {
    sendApiError(res, 404, "not_found", "API endpoint not found", {
      operationId: getOperationId(res),
    });
  });
}

function registerHomeRedirect(app: Express, homePath: string | null): void {
  if (!homePath) return;
  app.get("/", (_req: Request, res: Response) => {
    res.redirect(302, homePath);
  });
}

function registerSpaFallback(app: Express, staticDir: string, entryFile: string): void {
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "GET" || !req.accepts("html") || path.extname(req.path)) {
      next();
      return;
    }

    res.sendFile(entryFile, { root: staticDir }, (error) => {
      if (error) next();
    });
  });
}

function registerNotFound(app: Express): void {
  app.use((_req: Request, res: Response) => {
    res.status(404).type("text/plain").send("Not found");
  });
}

export function createServiceApp(options: ServiceAppOptions): Express {
  const definition = SERVICES[options.service];
  const logger = options.logger ?? createLogger(`http:${options.service}`);
  const app = express();

  app.disable("x-powered-by");
  app.use(applySecurityHeaders);
  app.use(operationContext);
  if (options.rateLimit !== false) {
    app.use("/api", createApiRateLimiter(options.rateLimit));
  }
  app.use(express.json({ limit: "1mb" }));
  registerApiRoutes(app, options);
  registerHomeRedirect(app, definition.homePath);
  if (options.mediaDir) {
    app.use(
      "/media",
      express.static(path.resolve(options.mediaDir), {
        index: false,
        fallthrough: true,
        dotfiles: "deny",
        maxAge: "1h",
      }),
    );
  }
  app.use(
    express.static(options.staticDir, {
      index: "index.html",
      redirect: true,
      fallthrough: true,
    }),
  );
  registerSpaFallback(app, options.staticDir, definition.entryFile);
  registerNotFound(app);
  app.use(createErrorHandler(logger));

  return app;
}
