import type { BrowserWindowConstructorOptions } from "electron";
import { createSecureWebPreferences } from "../shared/security-policy";

export interface MainWindowOptionsInput {
  preloadPath: string;
  iconPath?: string;
}

export function createMainWindowOptions(
  input: MainWindowOptionsInput,
): BrowserWindowConstructorOptions {
  return {
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    title: "7aseb",
    backgroundColor: "#f6f7fd",
    autoHideMenuBar: true,
    ...(input.iconPath ? { icon: input.iconPath } : {}),
    webPreferences: createSecureWebPreferences(input.preloadPath),
  };
}
