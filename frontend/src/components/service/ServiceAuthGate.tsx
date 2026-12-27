"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useTranslations } from "use-intl";
import { AuthLoading } from "@/components/auth/AuthLoading";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api-client";
import { loginWithPassword, refreshAuth, useAuth } from "@/lib/auth-store";

interface ServiceAuthGateProps {
  service: "kds" | "waiter";
  children: ReactNode;
}

export function ServiceAuthGate({ service, children }: ServiceAuthGateProps) {
  const t = useTranslations("serviceAuth");
  const loginT = useTranslations("login");
  const authT = useTranslations("auth");
  const auth = useAuth();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (auth.status === "loading") void refreshAuth();
  }, [auth.status]);

  function describeError(problem: unknown): string {
    if (problem instanceof ApiError) {
      if (problem.code === "invalid_credentials") return authT("errors.invalidCredentials");
      if (problem.code === "rate_limited") return authT("errors.rateLimited");
      if (problem.code === "validation_error") return authT("errors.validation");
      if (problem.code === "network_error") return authT("errors.network");
    }
    return authT("errors.generic");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await loginWithPassword(username, password);
    } catch (problem) {
      setError(describeError(problem));
    } finally {
      setSubmitting(false);
    }
  }

  if (auth.status === "loading") return <AuthLoading />;

  if (auth.status === "setup-required") {
    return (
      <AuthPageShell
        eyebrow={t("eyebrow")}
        title={t("setupRequiredTitle")}
        description={t("setupRequiredDescription")}
      >
        <p className="rounded-xl bg-surface-2 px-4 py-3 text-center text-sm text-muted">
          {t("setupRequiredHint")}
        </p>
      </AuthPageShell>
    );
  }

  if (auth.status === "unauthenticated") {
    const title = service === "kds" ? t("kdsTitle") : t("waiterTitle");
    const description = service === "kds" ? t("kdsDescription") : t("waiterDescription");
    return (
      <AuthPageShell eyebrow={t("eyebrow")} title={title} description={description}>
        <div className="space-y-4">
          <p className="text-sm text-muted">{t("loginHint")}</p>
          {error ? <Alert variant="error">{error}</Alert> : null}
          <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)}>
            <div className="space-y-2">
              <Label htmlFor="service-login-username">{loginT("username")}</Label>
              <Input
                id="service-login-username"
                dir="ltr"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete="username"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="service-login-password">{loginT("password")}</Label>
              <Input
                id="service-login-password"
                dir="ltr"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
            </div>
            <Button type="submit" size="lg" className="w-full" disabled={submitting}>
              {submitting ? loginT("loggingIn") : loginT("loginButton")}
            </Button>
          </form>
        </div>
      </AuthPageShell>
    );
  }

  return <>{children}</>;
}
