"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useTranslations } from "use-intl";
import { PaymentMethodsPanel } from "@/components/settings/PaymentMethodsPanel";
import { Alert } from "@/components/ui/alert";
import { AppIcon } from "@/components/ui/app-icon";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/components/ui/toaster";
import { ApiError } from "@/lib/api-client";
import { authApi } from "@/lib/auth-api";
import { useAuth } from "@/lib/auth-store";
import { settingsApi, type AppSettings } from "@/lib/settings-api";

interface SettingsFormState {
  storeName: string;
  locale: "ar" | "en";
  currency: string;
  country: string;
  timezone: string;
  taxEnabled: boolean;
  taxRate: string;
}

type LoadState = "loading" | "ready" | "forbidden" | "error";

function toFormState(settings: AppSettings): SettingsFormState {
  return {
    storeName: settings.storeName,
    locale: settings.locale,
    currency: settings.currency,
    country: settings.country,
    timezone: settings.timezone,
    taxEnabled: settings.taxEnabled,
    taxRate: String(settings.taxRate),
  };
}

export default function SettingsPage() {
  const t = useTranslations("settingsPage");
  const authT = useTranslations("auth");
  const auth = useAuth();
  const canView = auth.permissions.includes("settings.view");
  const canManage = auth.permissions.includes("settings.manage");

  const [loadState, setLoadState] = useState<LoadState>(canView ? "loading" : "forbidden");
  const [form, setForm] = useState<SettingsFormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [masterPin, setMasterPin] = useState("");
  const [savingMasterPin, setSavingMasterPin] = useState(false);
  const [masterPinError, setMasterPinError] = useState<string | null>(null);

  useEffect(() => {
    if (loadState !== "loading") return;

    let active = true;
    settingsApi
      .get()
      .then((settings) => {
        if (!active) return;
        setForm(toFormState(settings));
        setLoadState("ready");
      })
      .catch((problem: unknown) => {
        if (!active) return;
        setLoadState(problem instanceof ApiError && problem.status === 403 ? "forbidden" : "error");
      });

    return () => {
      active = false;
    };
  }, [loadState]);

  function updateField<K extends keyof SettingsFormState>(
    key: K,
    value: SettingsFormState[K],
  ): void {
    setForm((previous) => (previous ? { ...previous, [key]: value } : previous));
    setFieldErrors((previous) => {
      if (!(key in previous)) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!form || !canManage) return;

    setSaving(true);
    setSaveError(null);
    setFieldErrors({});

    try {
      const updated = await settingsApi.update({
        storeName: form.storeName,
        locale: form.locale,
        currency: form.currency,
        country: form.country,
        timezone: form.timezone,
        taxEnabled: form.taxEnabled,
        taxRate: form.taxRate.trim() === "" ? 0 : Number(form.taxRate),
      });
      setForm(toFormState(updated));
      toast.success(t("saved"));
    } catch (problem) {
      if (problem instanceof ApiError) {
        if (problem.code === "validation_error") {
          const errors: Record<string, string> = {};
          for (const issue of problem.issues) {
            if (!errors[issue.field]) errors[issue.field] = issue.message;
          }
          setFieldErrors(errors);
          setSaveError(authT("errors.validation"));
        } else if (problem.code === "forbidden") {
          setSaveError(authT("errors.forbidden"));
        } else if (problem.code === "network_error") {
          setSaveError(authT("errors.network"));
        } else {
          setSaveError(authT("errors.generic"));
        }
      } else {
        setSaveError(authT("errors.generic"));
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleMasterPinSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!canManage) return;

    setSavingMasterPin(true);
    setMasterPinError(null);
    try {
      await authApi.setMasterPin(masterPin);
      setMasterPin("");
      toast.success(t("masterPinSaved"));
    } catch (problem) {
      if (problem instanceof ApiError) {
        if (problem.code === "validation_error") setMasterPinError(authT("errors.validation"));
        else if (problem.code === "forbidden") setMasterPinError(authT("errors.forbidden"));
        else if (problem.code === "network_error") setMasterPinError(authT("errors.network"));
        else setMasterPinError(authT("errors.generic"));
      } else {
        setMasterPinError(authT("errors.generic"));
      }
    } finally {
      setSavingMasterPin(false);
    }
  }

  if (loadState === "forbidden") {
    return (
      <EmptyState
        icon={<AppIcon name="lock" className="h-5 w-5" />}
        title={t("accessDeniedTitle")}
        description={t("accessDeniedDescription")}
      />
    );
  }

  if (loadState === "loading") {
    return (
      <Card className="mx-auto max-w-3xl">
        <CardContent className="p-6 text-sm text-muted">{t("loading")}</CardContent>
      </Card>
    );
  }

  if (loadState === "error" || !form) {
    return (
      <div className="mx-auto max-w-3xl">
        <Alert variant="error">{t("loadError")}</Alert>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h2 className="text-2xl font-black tracking-tight text-ink">{t("title")}</h2>
        <p className="mt-1.5 text-sm leading-6 text-muted">{t("description")}</p>
      </div>

      {!canManage ? <Alert variant="info">{t("readOnlyHint")}</Alert> : null}
      {saveError ? <Alert variant="error">{saveError}</Alert> : null}

      <Card>
        <CardHeader>
          <CardTitle>{t("title")}</CardTitle>
          <CardDescription>{t("description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-5" onSubmit={(event) => void handleSubmit(event)} noValidate>
            <div className="space-y-2">
              <Label htmlFor="settings-store-name">{t("fields.storeName")}</Label>
              <Input
                id="settings-store-name"
                value={form.storeName}
                disabled={!canManage || saving}
                invalid={Boolean(fieldErrors.storeName)}
                onChange={(event) => updateField("storeName", event.target.value)}
              />
              {fieldErrors.storeName ? (
                <p className="text-xs font-semibold text-danger">{fieldErrors.storeName}</p>
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="settings-locale">{t("fields.locale")}</Label>
                <Select
                  value={form.locale}
                  disabled={!canManage || saving}
                  onValueChange={(value) => updateField("locale", value as "ar" | "en")}
                >
                  <SelectTrigger id="settings-locale">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ar">{t("fields.localeAr")}</SelectItem>
                    <SelectItem value="en">{t("fields.localeEn")}</SelectItem>
                  </SelectContent>
                </Select>
                {fieldErrors.locale ? (
                  <p className="text-xs font-semibold text-danger">{fieldErrors.locale}</p>
                ) : null}
              </div>

              <div className="space-y-2">
                <Label htmlFor="settings-currency">{t("fields.currency")}</Label>
                <Input
                  id="settings-currency"
                  dir="ltr"
                  value={form.currency}
                  disabled={!canManage || saving}
                  invalid={Boolean(fieldErrors.currency)}
                  onChange={(event) => updateField("currency", event.target.value)}
                />
                {fieldErrors.currency ? (
                  <p className="text-xs font-semibold text-danger">{fieldErrors.currency}</p>
                ) : null}
              </div>

              <div className="space-y-2">
                <Label htmlFor="settings-country">{t("fields.country")}</Label>
                <Input
                  id="settings-country"
                  dir="ltr"
                  value={form.country}
                  disabled={!canManage || saving}
                  invalid={Boolean(fieldErrors.country)}
                  onChange={(event) => updateField("country", event.target.value)}
                />
                {fieldErrors.country ? (
                  <p className="text-xs font-semibold text-danger">{fieldErrors.country}</p>
                ) : null}
              </div>

              <div className="space-y-2">
                <Label htmlFor="settings-timezone">{t("fields.timezone")}</Label>
                <Input
                  id="settings-timezone"
                  dir="ltr"
                  value={form.timezone}
                  disabled={!canManage || saving}
                  invalid={Boolean(fieldErrors.timezone)}
                  onChange={(event) => updateField("timezone", event.target.value)}
                />
                {fieldErrors.timezone ? (
                  <p className="text-xs font-semibold text-danger">{fieldErrors.timezone}</p>
                ) : null}
              </div>
            </div>

            <div className="space-y-3 border-t border-line pt-5">
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold text-ink">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-brand-600"
                  checked={form.taxEnabled}
                  disabled={!canManage || saving}
                  onChange={(event) => updateField("taxEnabled", event.target.checked)}
                />
                {t("fields.taxEnabled")}
              </label>
              <div className="max-w-xs space-y-2">
                <Label htmlFor="settings-tax-rate">{t("fields.taxRate")}</Label>
                <Input
                  id="settings-tax-rate"
                  dir="ltr"
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={form.taxRate}
                  disabled={!canManage || saving}
                  invalid={Boolean(fieldErrors.taxRate)}
                  onChange={(event) => updateField("taxRate", event.target.value)}
                />
                {fieldErrors.taxRate ? (
                  <p className="text-xs font-semibold text-danger">{fieldErrors.taxRate}</p>
                ) : null}
              </div>
            </div>

            {canManage ? (
              <div className="flex justify-end border-t border-line pt-5">
                <Button type="submit" disabled={saving}>
                  {saving ? t("saving") : t("save")}
                </Button>
              </div>
            ) : null}
          </form>
        </CardContent>
      </Card>

      <PaymentMethodsPanel canManage={canManage} />

      {canManage ? (
        <Card>
          <CardHeader>
            <CardTitle>{t("masterPinTitle")}</CardTitle>
            <CardDescription>{t("masterPinDescription")}</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-4"
              onSubmit={(event) => void handleMasterPinSubmit(event)}
              noValidate
            >
              {masterPinError ? <Alert variant="error">{masterPinError}</Alert> : null}
              <div className="max-w-xs space-y-2">
                <Label htmlFor="settings-master-pin">{t("masterPinLabel")}</Label>
                <Input
                  id="settings-master-pin"
                  dir="ltr"
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  autoComplete="off"
                  value={masterPin}
                  disabled={savingMasterPin}
                  onChange={(event) => setMasterPin(event.target.value)}
                  aria-describedby="settings-master-pin-hint"
                />
                <p id="settings-master-pin-hint" className="text-xs text-muted">
                  {t("masterPinHint")}
                </p>
              </div>
              <div className="flex justify-end">
                <Button type="submit" variant="secondary" disabled={savingMasterPin}>
                  {savingMasterPin ? t("masterPinSaving") : t("masterPinSave")}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
