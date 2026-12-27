"use client";

import { useSyncExternalStore } from "react";
import { ApiError } from "./api-client";
import { authApi } from "./auth-api";
import { clearStoredAuthToken, getStoredAuthToken, storeAuthToken } from "./auth-token";
import type { Permission, PublicUser } from "./auth-types";

export type AuthStateStatus = "loading" | "setup-required" | "unauthenticated" | "authenticated";

export interface AuthSnapshot {
  status: AuthStateStatus;
  user: PublicUser | null;
  permissions: readonly Permission[];
}

const LOADING_SNAPSHOT: AuthSnapshot = Object.freeze({
  status: "loading",
  user: null,
  permissions: [],
});

let snapshot: AuthSnapshot = LOADING_SNAPSHOT;
let inFlight: Promise<AuthSnapshot> | null = null;
const listeners = new Set<() => void>();

function setSnapshot(next: AuthSnapshot): void {
  snapshot = next;
  for (const listener of Array.from(listeners)) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): AuthSnapshot {
  return snapshot;
}

function getServerSnapshot(): AuthSnapshot {
  return LOADING_SNAPSHOT;
}

function unauthenticatedSnapshot(): AuthSnapshot {
  return { status: "unauthenticated", user: null, permissions: [] };
}

export async function refreshAuth(force = false): Promise<AuthSnapshot> {
  if (inFlight) return inFlight;
  if (!force && snapshot.status !== "loading") return snapshot;

  inFlight = (async () => {
    try {
      const status = await authApi.getStatus();
      if (!status.setupCompleted) {
        const next: AuthSnapshot = {
          status: "setup-required",
          user: null,
          permissions: [],
        };
        setSnapshot(next);
        return next;
      }

      if (!getStoredAuthToken()) {
        const next = unauthenticatedSnapshot();
        setSnapshot(next);
        return next;
      }

      try {
        const me = await authApi.me();
        const next: AuthSnapshot = {
          status: "authenticated",
          user: me.user,
          permissions: me.permissions,
        };
        setSnapshot(next);
        return next;
      } catch (error) {
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          clearStoredAuthToken();
          const next = unauthenticatedSnapshot();
          setSnapshot(next);
          return next;
        }
        throw error;
      }
    } catch {
      const next = unauthenticatedSnapshot();
      setSnapshot(next);
      return next;
    } finally {
      inFlight = null;
    }
  })();

  return inFlight;
}

export async function loginWithPassword(username: string, password: string): Promise<PublicUser> {
  const session = await authApi.login(username, password);
  storeAuthToken(session.token, session.expiresAt);
  setSnapshot({
    status: "authenticated",
    user: session.user,
    permissions: session.permissions,
  });
  return session.user;
}

export async function quickSwitchWithPin(userId: string, pin: string): Promise<PublicUser> {
  const session = await authApi.quickSwitch(userId, pin);
  storeAuthToken(session.token, session.expiresAt);
  setSnapshot({
    status: "authenticated",
    user: session.user,
    permissions: session.permissions,
  });
  return session.user;
}

export async function logoutCurrentUser(): Promise<void> {
  try {
    await authApi.logout();
  } catch {
    // Clear the local session even if the server session is already gone.
  }
  clearStoredAuthToken();
  setSnapshot(unauthenticatedSnapshot());
}

export function useAuth(): AuthSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
