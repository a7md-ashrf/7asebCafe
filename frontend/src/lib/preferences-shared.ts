export const PREFERENCES_STORAGE_KEY = "sevenaseb:preferences";

export const THEMES = ["light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

export const LOCALES = ["ar", "en"] as const;
export type Locale = (typeof LOCALES)[number];

export interface Preferences {
  theme: Theme;
  locale: Locale;
}

export const DEFAULT_PREFERENCES: Preferences = Object.freeze({
  theme: "light",
  locale: "ar",
});

export function parsePreferences(raw: string | null): Preferences {
  if (!raw) return DEFAULT_PREFERENCES;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return DEFAULT_PREFERENCES;

    const record = parsed as Record<string, unknown>;
    return {
      theme: record.theme === "dark" ? "dark" : "light",
      locale: record.locale === "en" ? "en" : "ar",
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}
