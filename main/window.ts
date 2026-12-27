import { BrowserWindow, shell } from "electron";
import { createMainWindowOptions } from "./window-options";

const LOAD_ATTEMPTS = 3;
const RETRY_DELAY_MS = 400;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function isLocalAppUrl(target: string, appUrl: string): boolean {
  try {
    return new URL(target).origin === new URL(appUrl).origin;
  } catch {
    return false;
  }
}

export function createMainWindow(input: {
  appUrl: string;
  preloadPath: string;
  iconPath?: string;
}): BrowserWindow {
  const window = new BrowserWindow(
    createMainWindowOptions({ preloadPath: input.preloadPath, iconPath: input.iconPath }),
  );

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) void shell.openExternal(url);
    return { action: "deny" };
  });

  window.webContents.on("will-navigate", (event, url) => {
    if (isLocalAppUrl(url, input.appUrl)) return;
    event.preventDefault();
    if (url.startsWith("https://")) void shell.openExternal(url);
  });

  return window;
}

export async function loadMainWindow(
  window: BrowserWindow,
  appUrl: string,
  attempts = LOAD_ATTEMPTS,
): Promise<void> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await window.loadURL(appUrl);
      return;
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await wait(RETRY_DELAY_MS * attempt);
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Unable to load the 7aseb window");
}
