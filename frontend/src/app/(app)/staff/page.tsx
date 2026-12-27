"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useTranslations } from "use-intl";
import { Alert } from "@/components/ui/alert";
import { AppIcon } from "@/components/ui/app-icon";
import { Badge } from "@/components/ui/badge";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "@/components/ui/toaster";
import { ApiError } from "@/lib/api-client";
import { USER_ROLES, type PublicUser, type UserRole } from "@/lib/auth-types";
import { useAuth } from "@/lib/auth-store";
import { usersApi } from "@/lib/users-api";

type LoadState = "loading" | "ready" | "forbidden" | "error";

interface CreateFormState {
  displayName: string;
  username: string;
  password: string;
  role: UserRole;
  pin: string;
}

const EMPTY_FORM: CreateFormState = {
  displayName: "",
  username: "",
  password: "",
  role: "cashier",
  pin: "",
};

function describeError(problem: unknown, t: ReturnType<typeof useTranslations<"auth">>): string {
  if (!(problem instanceof ApiError)) return t("errors.generic");
  if (problem.code === "username_taken") return t("errors.usernameTaken");
  if (problem.code === "last_owner_protected") return t("errors.lastOwnerProtected");
  if (problem.code === "cannot_deactivate_self") return t("errors.cannotDeactivateSelf");
  if (problem.code === "user_not_found") return t("errors.userNotFound");
  if (problem.code === "forbidden") return t("errors.forbidden");
  if (problem.code === "validation_error") return t("errors.validation");
  if (problem.code === "rate_limited") return t("errors.rateLimited");
  if (problem.code === "network_error") return t("errors.network");
  return t("errors.generic");
}

export default function StaffPage() {
  const t = useTranslations("staffPage");
  const authT = useTranslations("auth");
  const auth = useAuth();
  const canView = auth.permissions.includes("staff.view");
  const canManage = auth.permissions.includes("staff.manage");

  const [loadState, setLoadState] = useState<LoadState>(canView ? "loading" : "forbidden");
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [form, setForm] = useState<CreateFormState>(EMPTY_FORM);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    if (loadState !== "loading") return;

    let active = true;
    usersApi
      .list()
      .then((loadedUsers) => {
        if (!active) return;
        setUsers(loadedUsers);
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

  function updateForm<K extends keyof CreateFormState>(key: K, value: CreateFormState[K]): void {
    setForm((previous) => ({ ...previous, [key]: value }));
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!canManage) return;

    setCreating(true);
    setCreateError(null);
    try {
      const user = await usersApi.create({
        displayName: form.displayName,
        username: form.username,
        password: form.password,
        role: form.role,
        ...(form.pin.trim() ? { pin: form.pin.trim() } : {}),
      });
      setUsers((previous) => [...previous, user]);
      setForm(EMPTY_FORM);
      toast.success(t("created"));
    } catch (problem) {
      setCreateError(describeError(problem, authT));
    } finally {
      setCreating(false);
    }
  }

  async function applyUpdate(userId: string, patch: Parameters<typeof usersApi.update>[1]) {
    setUpdatingId(userId);
    try {
      const updated = await usersApi.update(userId, patch);
      setUsers((previous) => previous.map((user) => (user.id === userId ? updated : user)));
    } catch (problem) {
      toast.error(describeError(problem, authT));
    } finally {
      setUpdatingId(null);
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
      <Card className="mx-auto max-w-4xl">
        <CardContent className="p-6 text-sm text-muted">{t("loading")}</CardContent>
      </Card>
    );
  }

  if (loadState === "error") {
    return (
      <div className="mx-auto max-w-4xl">
        <Alert variant="error">{t("loadError")}</Alert>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <h2 className="text-2xl font-black tracking-tight text-ink">{t("title")}</h2>
        <p className="mt-1.5 text-sm leading-6 text-muted">{t("description")}</p>
      </div>

      {!canManage ? <Alert variant="info">{t("readOnlyHint")}</Alert> : null}

      {canManage ? (
        <Card>
          <CardHeader>
            <CardTitle>{t("addTitle")}</CardTitle>
            <CardDescription>{t("addDescription")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {createError ? <Alert variant="error">{createError}</Alert> : null}
            <form className="space-y-4" onSubmit={(event) => void handleCreate(event)} noValidate>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="staff-display-name">{t("displayName")}</Label>
                  <Input
                    id="staff-display-name"
                    value={form.displayName}
                    onChange={(event) => updateForm("displayName", event.target.value)}
                    disabled={creating}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="staff-username">{t("username")}</Label>
                  <Input
                    id="staff-username"
                    dir="ltr"
                    value={form.username}
                    onChange={(event) => updateForm("username", event.target.value)}
                    disabled={creating}
                    autoComplete="off"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="staff-password">{t("password")}</Label>
                  <Input
                    id="staff-password"
                    dir="ltr"
                    type="password"
                    value={form.password}
                    onChange={(event) => updateForm("password", event.target.value)}
                    disabled={creating}
                    autoComplete="new-password"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="staff-role">{t("role")}</Label>
                  <Select
                    value={form.role}
                    disabled={creating}
                    onValueChange={(value) => updateForm("role", value as UserRole)}
                  >
                    <SelectTrigger id="staff-role">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {USER_ROLES.map((role) => (
                        <SelectItem key={role} value={role}>
                          {authT(`roles.${role}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="staff-pin">{t("pinOptional")}</Label>
                  <Input
                    id="staff-pin"
                    dir="ltr"
                    inputMode="numeric"
                    value={form.pin}
                    onChange={(event) => updateForm("pin", event.target.value)}
                    disabled={creating}
                    autoComplete="off"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <Button type="submit" disabled={creating}>
                  {creating ? t("adding") : t("addButton")}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <div className="space-y-3">
        <h3 className="text-sm font-extrabold text-ink">{t("listTitle")}</h3>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("columns.name")}</TableHead>
              <TableHead>{t("columns.role")}</TableHead>
              <TableHead>{t("columns.pin")}</TableHead>
              <TableHead>{t("columns.active")}</TableHead>
              <TableHead>{t("columns.actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.map((user) => {
              const busy = updatingId === user.id;
              return (
                <TableRow key={user.id}>
                  <TableCell>
                    <p className="font-semibold text-ink">{user.displayName}</p>
                    <p className="text-xs text-muted" dir="ltr">
                      @{user.username}
                    </p>
                  </TableCell>
                  <TableCell className="min-w-40">
                    {canManage ? (
                      <Select
                        value={user.role}
                        disabled={busy}
                        onValueChange={(value) =>
                          void applyUpdate(user.id, { role: value as UserRole })
                        }
                      >
                        <SelectTrigger aria-label={t("columns.role")} className="min-h-10">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {USER_ROLES.map((role) => (
                            <SelectItem key={role} value={role}>
                              {authT(`roles.${role}`)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <span>{authT(`roles.${user.role}`)}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={user.hasPin ? "success" : "neutral"}>
                      {user.hasPin ? t("pinSet") : t("pinNotSet")}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={user.active ? "success" : "neutral"}>
                      {user.active ? t("active") : t("inactive")}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {canManage ? (
                      <Button
                        variant={user.active ? "outline" : "secondary"}
                        size="sm"
                        disabled={busy}
                        onClick={() => void applyUpdate(user.id, { active: !user.active })}
                      >
                        {user.active ? t("deactivate") : t("activate")}
                      </Button>
                    ) : (
                      <span className="text-xs text-muted">—</span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
