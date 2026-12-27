"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useTranslations } from "use-intl";
import { AuthLoading } from "@/components/auth/AuthLoading";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ApiError } from "@/lib/api-client";
import { authApi } from "@/lib/auth-api";
import { refreshAuth, useAuth } from "@/lib/auth-store";

interface SetupFormState {
  storeName: string;
  locale: "ar" | "en";
  currency: string;
  country: string;
  timezone: string;
  taxEnabled: boolean;
  taxRate: string;
  ownerName: string;
  username: string;
  password: string;
  pin: string;
}

const INITIAL_FORM: SetupFormState = {
  storeName: "",
  locale: "ar",
  currency: "EGP",
  country: "EG",
  timezone: "Africa/Cairo",
  taxEnabled: false,
  taxRate: "0",
  ownerName: "",
  username: "owner",
  password: "",
  pin: "",
};

function errorMessageFor(error: unknown, t: ReturnType<typeof useTranslations<"auth">>): string {
  if (!(error instanceof ApiError)) return t("errors.generic");
  if (error.code === "validation_error") return t("errors.validation");
  if (error.code === "network_error") return t("errors.network");
  if (error.code === "rate_limited") return t("errors.rateLimited");
  if (error.code === "setup_already_completed") return t("errors.setupAlreadyCompleted");
  return t("errors.generic");
}

export default function SetupPage() {
  const router = useRouter();
  const authT = useTranslations("auth");
  const t = useTranslations("setup");
  const auth = useAuth();
  const [form, setForm] = useState<SetupFormState>(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (auth.status === "loading") void refreshAuth();
  }, [auth.status]);

  useEffect(() => {
    if (auth.status === "authenticated") router.replace("/");
    else if (auth.status === "unauthenticated") router.replace("/login");
  }, [auth.status, router]);

  if (auth.status !== "setup-required") return <AuthLoading />;

  function updateField<K extends keyof SetupFormState>(key: K, value: SetupFormState[K]): void {
    setForm((previous) => ({ ...previous, [key]: value }));
    setFieldErrors((previous) => {
      if (!(key in previous)) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSubmitting(true);
    setFormError(null);
    setFieldErrors({});

    try {
      await authApi.setup({
        storeName: form.storeName,
        locale: form.locale,
        currency: form.currency,
        country: form.country,
        timezone: form.timezone,
        taxEnabled: form.taxEnabled,
        taxRate: form.taxRate.trim() === "" ? 0 : Number(form.taxRate),
        ownerName: form.ownerName,
        username: form.username,
        password: form.password,
        ...(form.pin.trim() ? { pin: form.pin.trim() } : {}),
      });
      await refreshAuth(true);
      router.replace("/login");
    } catch (error) {
      if (error instanceof ApiError) {
        const nextFieldErrors: Record<string, string> = {};
        for (const issue of error.issues) {
          if (!nextFieldErrors[issue.field]) nextFieldErrors[issue.field] = issue.message;
        }
        setFieldErrors(nextFieldErrors);
      }
      setFormError(errorMessageFor(error, authT));
    } finally {
      setSubmitting(false);
    }
  }

  function fieldError(field: string): string | undefined {
    return fieldErrors[field];
  }

  return (
    <AuthPageShell eyebrow={t("eyebrow")} title={t("title")} description={t("description")}>
      <form className="space-y-6" onSubmit={(event) => void handleSubmit(event)} noValidate>
        {formError ? <Alert variant="error">{formError}</Alert> : null}

        <section className="space-y-4">
          <h2 className="text-sm font-extrabold text-ink">{t("storeSection")}</h2>
          <div className="space-y-2">
            <Label htmlFor="setup-store-name">{t("storeName")}</Label>
            <Input
              id="setup-store-name"
              value={form.storeName}
              onChange={(event) => updateField("storeName", event.target.value)}
              invalid={Boolean(fieldError("storeName"))}
              autoComplete="organization"
            />
            {fieldError("storeName") ? (
              <p className="text-xs font-semibold text-danger">{fieldError("storeName")}</p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="setup-locale">{t("locale")}</Label>
              <Select
                value={form.locale}
                onValueChange={(value) => updateField("locale", value as "ar" | "en")}
              >
                <SelectTrigger id="setup-locale">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ar">{t("localeAr")}</SelectItem>
                  <SelectItem value="en">{t("localeEn")}</SelectItem>
                </SelectContent>
              </Select>
              {fieldError("locale") ? (
                <p className="text-xs font-semibold text-danger">{fieldError("locale")}</p>
              ) : null}
            </div>
            <div className="space-y-2">
              <Label htmlFor="setup-currency">{t("currency")}</Label>
              <Input
                id="setup-currency"
                dir="ltr"
                value={form.currency}
                onChange={(event) => updateField("currency", event.target.value)}
                invalid={Boolean(fieldError("currency"))}
              />
              {fieldError("currency") ? (
                <p className="text-xs font-semibold text-danger">{fieldError("currency")}</p>
              ) : null}
            </div>
            <div className="space-y-2">
              <Label htmlFor="setup-country">{t("country")}</Label>
              <Input
                id="setup-country"
                dir="ltr"
                value={form.country}
                onChange={(event) => updateField("country", event.target.value)}
                invalid={Boolean(fieldError("country"))}
              />
              {fieldError("country") ? (
                <p className="text-xs font-semibold text-danger">{fieldError("country")}</p>
              ) : null}
            </div>
            <div className="space-y-2">
              <Label htmlFor="setup-timezone">{t("timezone")}</Label>
              <Input
                id="setup-timezone"
                dir="ltr"
                value={form.timezone}
                onChange={(event) => updateField("timezone", event.target.value)}
                invalid={Boolean(fieldError("timezone"))}
              />
              {fieldError("timezone") ? (
                <p className="text-xs font-semibold text-danger">{fieldError("timezone")}</p>
              ) : null}
            </div>
          </div>
        </section>

        <section className="space-y-3 border-t border-line pt-5">
          <h2 className="text-sm font-extrabold text-ink">{t("taxSection")}</h2>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold text-ink">
            <input
              type="checkbox"
              className="h-4 w-4 accent-brand-600"
              checked={form.taxEnabled}
              onChange={(event) => updateField("taxEnabled", event.target.checked)}
            />
            {t("taxEnabled")}
          </label>
          <div className="max-w-xs space-y-2">
            <Label htmlFor="setup-tax-rate">{t("taxRate")}</Label>
            <Input
              id="setup-tax-rate"
              dir="ltr"
              type="number"
              min="0"
              max="100"
              step="0.01"
              value={form.taxRate}
              onChange={(event) => updateField("taxRate", event.target.value)}
              invalid={Boolean(fieldError("taxRate"))}
            />
            {fieldError("taxRate") ? (
              <p className="text-xs font-semibold text-danger">{fieldError("taxRate")}</p>
            ) : null}
          </div>
        </section>

        <section className="space-y-4 border-t border-line pt-5">
          <h2 className="text-sm font-extrabold text-ink">{t("ownerSection")}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="setup-owner-name">{t("ownerName")}</Label>
              <Input
                id="setup-owner-name"
                value={form.ownerName}
                onChange={(event) => updateField("ownerName", event.target.value)}
                invalid={Boolean(fieldError("ownerName"))}
                autoComplete="name"
              />
              {fieldError("ownerName") ? (
                <p className="text-xs font-semibold text-danger">{fieldError("ownerName")}</p>
              ) : null}
            </div>
            <div className="space-y-2">
              <Label htmlFor="setup-username">{t("username")}</Label>
              <Input
                id="setup-username"
                dir="ltr"
                value={form.username}
                onChange={(event) => updateField("username", event.target.value)}
                invalid={Boolean(fieldError("username"))}
                autoComplete="username"
              />
              {fieldError("username") ? (
                <p className="text-xs font-semibold text-danger">{fieldError("username")}</p>
              ) : null}
            </div>
            <div className="space-y-2">
              <Label htmlFor="setup-password">{t("password")}</Label>
              <Input
                id="setup-password"
                dir="ltr"
                type="password"
                value={form.password}
                onChange={(event) => updateField("password", event.target.value)}
                invalid={Boolean(fieldError("password"))}
                autoComplete="new-password"
                aria-describedby="setup-password-hint"
              />
              <p id="setup-password-hint" className="text-xs text-muted">
                {t("passwordHint")}
              </p>
              {fieldError("password") ? (
                <p className="text-xs font-semibold text-danger">{fieldError("password")}</p>
              ) : null}
            </div>
            <div className="space-y-2">
              <Label htmlFor="setup-pin">{t("pin")}</Label>
              <Input
                id="setup-pin"
                dir="ltr"
                inputMode="numeric"
                value={form.pin}
                onChange={(event) => updateField("pin", event.target.value)}
                invalid={Boolean(fieldError("pin"))}
                autoComplete="off"
                aria-describedby="setup-pin-hint"
              />
              <p id="setup-pin-hint" className="text-xs text-muted">
                {t("pinHint")}
              </p>
              {fieldError("pin") ? (
                <p className="text-xs font-semibold text-danger">{fieldError("pin")}</p>
              ) : null}
            </div>
          </div>
        </section>

        <Button type="submit" size="lg" className="w-full" disabled={submitting}>
          {submitting ? t("submitting") : t("submit")}
        </Button>
      </form>
    </AuthPageShell>
  );
}
