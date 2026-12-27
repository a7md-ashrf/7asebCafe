"use client";

import { useSyncExternalStore } from "react";
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_STORAGE_KEY,
  parsePreferences,
  type Locale,
  type Preferences,
  type Theme,
} from "./preferences-shared";

let currentPreferences: Preferences | null = null;
const listeners = new Set<() => void>();

function readStoredPreferences(): Preferences {
  if (typeof window === "undefined") return DEFAULT_PREFERENCES;

  try {
    return parsePreferences(window.localStorage.getItem(PREFERENCES_STORAGE_KEY));
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function getSnapshot(): Preferences {
  if (currentPreferences === null) currentPreferences = readStoredPreferences();
  return currentPreferences;
}

function getServerSnapshot(): Preferences {
  return DEFAULT_PREFERENCES;
}

function applyPreferences(preferences: Preferences): void {
  if (typeof document === "undefined") return;

  const root = document.documentElement;
  root.lang = preferences.locale;
  root.dir = preferences.locale === "ar" ? "rtl" : "ltr";
  root.classList.toggle("dark", preferences.theme === "dark");
}

function emit(): void {
  for (const listener of Array.from(listeners)) listener();
}

function updatePreferences(next: Preferences): void {
  currentPreferences = next;

  try {
    window.localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage can be unavailable in private or restricted sessions.
  }

  applyPreferences(next);
  emit();
}

export function setTheme(theme: Theme): void {
  updatePreferences({ ...getSnapshot(), theme });
}

export function setLocale(locale: Locale): void {
  updatePreferences({ ...getSnapshot(), locale });
}

export function toggleTheme(): void {
  setTheme(getSnapshot().theme === "dark" ? "light" : "dark");
}

export function toggleLocale(): void {
  setLocale(getSnapshot().locale === "ar" ? "en" : "ar");
}

function handleStorage(event: StorageEvent): void {
  if (event.key !== PREFERENCES_STORAGE_KEY && event.key !== null) return;
  currentPreferences = readStoredPreferences();
  applyPreferences(currentPreferences);
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) window.addEventListener("storage", handleStorage);

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", handleStorage);
  };
}

export function usePreferences(): Preferences {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
