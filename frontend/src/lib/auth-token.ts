const AUTH_STORAGE_KEY = "sevenaseb:auth";

interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getStorage(): KeyValueStorage | null {
  const runtime = globalThis as { localStorage?: KeyValueStorage };
  return runtime.localStorage ?? null;
}

export function getStoredAuthToken(): string | null {
  const storage = getStorage();
  if (!storage) return null;

  try {
    const raw = storage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;

    const record = parsed as { token?: unknown; expiresAt?: unknown };
    if (typeof record.token !== "string" || typeof record.expiresAt !== "string") return null;

    const expiresAt = Date.parse(record.expiresAt);
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      storage.removeItem(AUTH_STORAGE_KEY);
      return null;
    }
    return record.token;
  } catch {
    return null;
  }
}

export function storeAuthToken(token: string, expiresAt: string): void {
  const storage = getStorage();
  if (!storage) return;

  try {
    storage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ token, expiresAt }));
  } catch {
    // Storage may be unavailable in restricted browser sessions.
  }
}

export function clearStoredAuthToken(): void {
  const storage = getStorage();
  if (!storage) return;

  try {
    storage.removeItem(AUTH_STORAGE_KEY);
  } catch {
    // Storage may be unavailable in restricted browser sessions.
  }
}
