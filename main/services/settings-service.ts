import {
  applySettingsPatch,
  parseSettingsPatch,
  resolveStoredSettings,
  type AppSettings,
} from "../../shared/settings";
import type { SqliteDatabase } from "../db/connection";
import { getJsonSetting, setJsonSetting } from "../db/settings-repository";

const APP_SETTINGS_KEY = "app.settings";

export function getAppSettings(database: SqliteDatabase): AppSettings {
  return resolveStoredSettings(getJsonSetting(database, APP_SETTINGS_KEY));
}

export function saveAppSettings(database: SqliteDatabase, settings: AppSettings): void {
  setJsonSetting(database, APP_SETTINGS_KEY, settings);
}

export function updateAppSettings(database: SqliteDatabase, input: unknown): AppSettings {
  const patch = parseSettingsPatch(input);
  const next = applySettingsPatch(getAppSettings(database), patch);
  saveAppSettings(database, next);
  return next;
}
