"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useTranslations } from "use-intl";
import { AuthLoading } from "@/components/auth/AuthLoading";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { Alert } from "@/components/ui/alert";
import { AppIcon } from "@/components/ui/app-icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api-client";
import { authApi } from "@/lib/auth-api";
import { loginWithPassword, quickSwitchWithPin, refreshAuth, useAuth } from "@/lib/auth-store";
import type { QuickSwitchUser } from "@/lib/auth-types";

export default function LoginPage() {
  const router = useRouter();
  const authT = useTranslations("auth");
  const t = useTranslations("login");
  const auth = useAuth();

  const [preparing, setPreparing] = useState(true);
  const [profiles, setProfiles] = useState<QuickSwitchUser[]>([]);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [switching, setSwitching] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function prepare(): Promise<void> {
      const state = await refreshAuth(true);
      if (!active) return;
      if (state.status === "setup-required") {
        router.replace("/setup");
        return;
      }
      if (state.status === "authenticated") {
        router.replace("/");
        return;
      }

      try {
        const users = await authApi.listQuickSwitchUsers();
        if (active) setProfiles(users);
      } catch {
        // Quick switch is optional; password login remains available.
      }
      if (active) setPreparing(false);
    }

    void prepare();
    return () => {
      active = false;
    };
  }, [router]);

  function describeError(problem: unknown): string {
    if (problem instanceof ApiError) {
      if (problem.code === "invalid_credentials") return authT("errors.invalidCredentials");
      if (problem.code === "rate_limited") return authT("errors.rateLimited");
      if (problem.code === "validation_error") return authT("errors.validation");
      if (problem.code === "network_error") return authT("errors.network");
    }
    return authT("errors.generic");
  }

  async function handlePasswordLogin(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await loginWithPassword(username, password);
      router.replace("/");
    } catch (problem) {
      setError(describeError(problem));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleQuickSwitch(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!selectedId) {
      setSwitchError(authT("errors.validation"));
      return;
    }
    setSwitching(true);
    setSwitchError(null);
    try {
      await quickSwitchWithPin(selectedId, pin);
      router.replace("/");
    } catch (problem) {
      setSwitchError(describeError(problem));
    } finally {
      setSwitching(false);
    }
  }

  if (preparing || auth.status === "loading" || auth.status === "authenticated") {
    return <AuthLoading />;
  }

  return (
    <AuthPageShell eyebrow={t("eyebrow")} title={t("title")} description={t("description")}>
      <div className="space-y-6">
        <section className="space-y-4">
          <h2 className="text-sm font-extrabold text-ink">{t("passwordSection")}</h2>
          {error ? <Alert variant="error">{error}</Alert> : null}
          <form className="space-y-4" onSubmit={(event) => void handlePasswordLogin(event)}>
            <div className="space-y-2">
              <Label htmlFor="login-username">{t("username")}</Label>
              <Input
                id="login-username"
                dir="ltr"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete="username"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="login-password">{t("password")}</Label>
              <Input
                id="login-password"
                dir="ltr"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
            </div>
            <Button type="submit" size="lg" className="w-full" disabled={submitting}>
              {submitting ? t("loggingIn") : t("loginButton")}
            </Button>
          </form>
        </section>

        <section className="space-y-3 border-t border-line pt-5">
          <div>
            <h2 className="text-sm font-extrabold text-ink">{t("quickSwitchSection")}</h2>
            <p className="mt-1 text-xs leading-6 text-muted">{t("quickSwitchHint")}</p>
          </div>

          {profiles.length === 0 ? (
            <p className="rounded-xl bg-surface-2 px-3 py-2.5 text-xs text-muted">
              {t("quickSwitchEmpty")}
            </p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {profiles.map((profile) => {
                const selected = profile.id === selectedId;
                return (
                  <button
                    key={profile.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(profile.id);
                      setPin("");
                      setSwitchError(null);
                    }}
                    aria-pressed={selected}
                    className={`flex min-h-11 items-center gap-3 rounded-xl border px-3 py-2.5 text-start transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40 ${
                      selected
                        ? "border-accent bg-accent-soft text-accent-soft-ink"
                        : "border-line bg-surface-2/60 text-ink hover:bg-surface-hover"
                    }`}
                  >
                    <AppIcon name="key-round" className="h-4 w-4" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">
                        {profile.displayName}
                      </span>
                      <span className="block text-xs opacity-75">
                        {authT(`roles.${profile.role}`)}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {selectedId ? (
            <form className="space-y-3" onSubmit={(event) => void handleQuickSwitch(event)}>
              {switchError ? <Alert variant="error">{switchError}</Alert> : null}
              <div className="space-y-2">
                <Label htmlFor="login-pin">{t("pinLabel")}</Label>
                <Input
                  id="login-pin"
                  dir="ltr"
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  autoComplete="off"
                  value={pin}
                  onChange={(event) => setPin(event.target.value)}
                  required
                />
              </div>
              <Button type="submit" variant="secondary" className="w-full" disabled={switching}>
                {switching ? t("switching") : t("quickSwitchButton")}
              </Button>
            </form>
          ) : null}
        </section>
      </div>
    </AuthPageShell>
  );
}
