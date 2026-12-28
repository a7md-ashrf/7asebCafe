import { app, BrowserWindow, dialog, ipcMain } from "electron";
import fs from "node:fs";
import path from "node:path";
import { DEFAULT_PORTS, resolvePort } from "../shared/ports";
import { openApplicationDatabase, resolveDataDirOverride, type ApplicationDatabase } from "./db";
import { loadEnvFile } from "./env";
import type { RunningServer } from "./http/running-server";
import { createLogger } from "./logging/logger";
import { startKdsServer } from "./kds-server";
import { loadOrCreateJwtSecret } from "./security/jwt-secret";
import { startPosServer } from "./server";
import { startServerApp } from "./server-app";
import { createMainWindow, loadMainWindow } from "./window";

loadEnvFile(path.join(app.getAppPath(), ".env"));

const logger = createLogger("app");

let mainWindow: BrowserWindow | null = null;
let primaryServer: RunningServer | null = null;
let runningServers: RunningServer[] = [];
let applicationDatabase: ApplicationDatabase | null = null;
let quittingAfterShutdown = false;

function resolveStaticDir(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, "frontend-out")
    : path.join(app.getAppPath(), "frontend", "out");
}

function openMainWindow(appUrl: string): BrowserWindow {
  const staticDir = resolveStaticDir();
  const preloadPath = path.join(__dirname, "preload.js");
  const iconCandidate = path.join(staticDir, "brand", "7-logo.png");
  const iconPath = fs.existsSync(iconCandidate) ? iconCandidate : undefined;

  const window = createMainWindow({ appUrl, preloadPath, iconPath });

  window.once("ready-to-show", () => {
    window.show();
  });

  window.on("closed", () => {
    if (mainWindow === window) mainWindow = null;
  });

  void loadMainWindow(window, appUrl).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    dialog.showErrorBox("7aseb could not load", message);
    app.quit();
  });

  return window;
}

async function shutdownServices(): Promise<void> {
  const servers = runningServers;
  const database = applicationDatabase;
  primaryServer = null;
  runningServers = [];
  applicationDatabase = null;

  await Promise.allSettled(servers.map((server) => server.close()));

  if (database) {
    try {
      database.close();
    } catch {
      // Shutdown is best-effort; the process is already exiting.
    }
  }
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();

if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(async () => {
    ipcMain.handle("app:info", () => ({
      name: app.getName(),
      version: app.getVersion(),
      platform: process.platform,
    }));

    const staticDir = resolveStaticDir();

    try {
      const port = resolvePort(process.env.PORT, DEFAULT_PORTS.pos);
      const dataDir = resolveDataDirOverride() ?? app.getPath("userData");
      const jwtSecret = loadOrCreateJwtSecret(dataDir);
      const database = await openApplicationDatabase({ dataDir, logger });
      applicationDatabase = database;
      primaryServer = await startPosServer({
        staticDir,
        port,
        version: app.getVersion(),
        database: database.db,
        mediaDir: database.paths.mediaDir,
        jwtSecret,
      });
      runningServers.push(primaryServer);

      try {
        runningServers.push(
          await startKdsServer({
            staticDir,
            port: resolvePort(process.env.KDS_PORT, DEFAULT_PORTS.kds),
            version: app.getVersion(),
            database: database.db,
            jwtSecret,
          }),
        );
      } catch (error) {
        logger.warn("KDS server did not start", {
          error: error instanceof Error ? error.message : String(error),
        });
      }

      try {
        runningServers.push(
          await startServerApp({
            staticDir,
            port: resolvePort(process.env.SERVER_APP_PORT, DEFAULT_PORTS.serverApp),
            version: app.getVersion(),
            mediaDir: database.paths.mediaDir,
            database: database.db,
            jwtSecret,
          }),
        );
      } catch (error) {
        logger.warn("Server App did not start", {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error("Startup failed", { error: message });
      await shutdownServices();
      dialog.showErrorBox("7aseb could not start", message);
      app.quit();
      return;
    }

    if (!primaryServer) return;
    mainWindow = openMainWindow(primaryServer.url);

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length !== 0 || !primaryServer) return;
      mainWindow = openMainWindow(primaryServer.url);
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });

  app.on("before-quit", (event) => {
    if ((runningServers.length === 0 && !applicationDatabase) || quittingAfterShutdown) return;
    event.preventDefault();
    void shutdownServices().finally(() => {
      quittingAfterShutdown = true;
      app.quit();
    });
  });
}
