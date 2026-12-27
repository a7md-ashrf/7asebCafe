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
import { PAYMENT_METHOD_KINDS, type PaymentMethodKind } from "@/lib/orders-api";
import { paymentMethodsApi, type PaymentMethod } from "@/lib/payments-api";
import { useOrderErrorMessage } from "@/lib/use-order-error";

interface PaymentMethodsPanelProps {
  canManage: boolean;
}

function parseSortOrder(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === "") return 0;
  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 1_000_000) return null;
  return parsed;
}

export function PaymentMethodsPanel({ canManage }: PaymentMethodsPanelProps) {
  const t = useTranslations("settingsPage.paymentMethods");
  const labels = useTranslations("orderLabels");
  const describeError = useOrderErrorMessage();

  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [methods, setMethods] = useState<PaymentMethod[]>([]);

  const [newName, setNewName] = useState("");
  const [newKind, setNewKind] = useState<PaymentMethodKind>("custom");
  const [newSort, setNewSort] = useState("0");
  const [adding, setAdding] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editKind, setEditKind] = useState<PaymentMethodKind>("custom");
  const [editSort, setEditSort] = useState("0");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    paymentMethodsApi
      .list()
      .then((loaded) => {
        if (!active) return;
        setMethods(loaded);
        setState("ready");
      })
      .catch((problem: unknown) => {
        if (!active) return;
        setLoadError(describeError(problem));
        setState("error");
      });
    return () => {
      active = false;
    };
  }, [describeError]);

  async function reloadMethods(): Promise<void> {
    setMethods(await paymentMethodsApi.list());
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!canManage || adding) return;
    setFormError(null);
    const name = newName.trim();
    if (name.length < 1 || name.length > 80) {
      setFormError(t("invalidName"));
      return;
    }
    const sortOrder = parseSortOrder(newSort);
    if (sortOrder === null) {
      setFormError(t("invalidOrder"));
      return;
    }

    setAdding(true);
    try {
      await paymentMethodsApi.create({ name, kind: newKind, sortOrder });
      await reloadMethods();
      setNewName("");
      setNewKind("custom");
      setNewSort("0");
      toast.success(t("created"));
    } catch (problem) {
      setFormError(describeError(problem));
    } finally {
      setAdding(false);
    }
  }

  function startEditing(method: PaymentMethod): void {
    setEditingId(method.id);
    setEditName(method.name);
    setEditKind(method.kind);
    setEditSort(String(method.sortOrder));
    setActionError(null);
  }

  async function handleSaveEdit(method: PaymentMethod): Promise<void> {
    if (!canManage || busyId) return;
    setActionError(null);
    const name = editName.trim();
    if (name.length < 1 || name.length > 80) {
      setActionError(t("invalidName"));
      return;
    }
    const sortOrder = parseSortOrder(editSort);
    if (sortOrder === null) {
      setActionError(t("invalidOrder"));
      return;
    }
    setBusyId(method.id);
    try {
      await paymentMethodsApi.update(method.id, { name, kind: editKind, sortOrder });
      await reloadMethods();
      setEditingId(null);
      toast.success(t("saved"));
    } catch (problem) {
      setActionError(describeError(problem));
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleActive(method: PaymentMethod): Promise<void> {
    if (!canManage || busyId) return;
    setActionError(null);
    setBusyId(method.id);
    try {
      await paymentMethodsApi.update(method.id, { active: !method.active });
      await reloadMethods();
      toast.success(t("saved"));
    } catch (problem) {
      setActionError(describeError(problem));
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(method: PaymentMethod): Promise<void> {
    if (!canManage || busyId) return;
    if (!window.confirm(t("deleteConfirm"))) return;
    setActionError(null);
    setBusyId(method.id);
    try {
      await paymentMethodsApi.remove(method.id);
      await reloadMethods();
      if (editingId === method.id) setEditingId(null);
      toast.success(t("deleted"));
    } catch (problem) {
      setActionError(describeError(problem));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {actionError ? <Alert variant="error">{actionError}</Alert> : null}

        {canManage ? (
          <form
            className="rounded-xl border border-line bg-surface-2/40 p-4"
            onSubmit={(event) => void handleCreate(event)}
            noValidate
          >
            {formError ? (
              <Alert variant="error" className="mb-3">
                {formError}
              </Alert>
            ) : null}
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-56 flex-1 space-y-1.5">
                <Label htmlFor="pm-new-name" className="text-xs text-muted">
                  {t("nameLabel")}
                </Label>
                <Input
                  id="pm-new-name"
                  maxLength={80}
                  value={newName}
                  disabled={adding}
                  placeholder={t("newPlaceholder")}
                  onChange={(event) => setNewName(event.target.value)}
                />
              </div>
              <div className="w-36 space-y-1.5">
                <Label htmlFor="pm-new-kind" className="text-xs text-muted">
                  {t("kindLabel")}
                </Label>
                <Select
                  value={newKind}
                  onValueChange={(value) => setNewKind(value as PaymentMethodKind)}
                >
                  <SelectTrigger id="pm-new-kind">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PAYMENT_METHOD_KINDS.map((kind) => (
                      <SelectItem key={kind} value={kind}>
                        {labels(`paymentKinds.${kind}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="w-24 space-y-1.5">
                <Label htmlFor="pm-new-sort" className="text-xs text-muted">
                  {t("sortOrderLabel")}
                </Label>
                <Input
                  id="pm-new-sort"
                  dir="ltr"
                  type="number"
                  min="0"
                  value={newSort}
                  disabled={adding}
                  onChange={(event) => setNewSort(event.target.value)}
                />
              </div>
              <Button type="submit" disabled={adding}>
                {adding ? t("adding") : t("add")}
              </Button>
            </div>
          </form>
        ) : null}

        {state === "loading" ? (
          <p className="text-sm text-muted">{t("loading")}</p>
        ) : state === "error" ? (
          <Alert variant="error">{loadError ?? t("loadError")}</Alert>
        ) : methods.length === 0 ? (
          <EmptyState icon={<AppIcon name="wallet" className="h-5 w-5" />} title={t("empty")} />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("columns.name")}</TableHead>
                <TableHead>{t("columns.kind")}</TableHead>
                <TableHead>{t("columns.order")}</TableHead>
                <TableHead>{t("columns.status")}</TableHead>
                <TableHead>{t("columns.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {methods.map((method) => {
                const editing = editingId === method.id;
                const busy = busyId === method.id;
                return (
                  <TableRow key={method.id}>
                    <TableCell>
                      {editing ? (
                        <Input
                          aria-label={t("nameLabel")}
                          maxLength={80}
                          value={editName}
                          disabled={busy}
                          onChange={(event) => setEditName(event.target.value)}
                          className="max-w-xs"
                        />
                      ) : (
                        <span className="font-semibold text-ink">{method.name}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {editing ? (
                        <Select
                          value={editKind}
                          onValueChange={(value) => setEditKind(value as PaymentMethodKind)}
                        >
                          <SelectTrigger aria-label={t("kindLabel")} className="w-36">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {PAYMENT_METHOD_KINDS.map((kind) => (
                              <SelectItem key={kind} value={kind}>
                                {labels(`paymentKinds.${kind}`)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <span className="text-sm text-ink">
                          {labels(`paymentKinds.${method.kind}`)}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      {editing ? (
                        <Input
                          aria-label={t("sortOrderLabel")}
                          dir="ltr"
                          type="number"
                          min="0"
                          value={editSort}
                          disabled={busy}
                          onChange={(event) => setEditSort(event.target.value)}
                          className="w-24"
                        />
                      ) : (
                        <span className="tabular-nums">{method.sortOrder}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant={method.active ? "success" : "neutral"}>
                        {method.active ? t("active") : t("inactive")}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-2">
                        {editing ? (
                          <>
                            <Button
                              size="sm"
                              disabled={busy}
                              onClick={() => void handleSaveEdit(method)}
                            >
                              {t("save")}
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={busy}
                              onClick={() => setEditingId(null)}
                            >
                              {t("cancel")}
                            </Button>
                          </>
                        ) : canManage ? (
                          <>
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={busyId !== null}
                              onClick={() => startEditing(method)}
                            >
                              {t("edit")}
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={busyId !== null}
                              onClick={() => void handleToggleActive(method)}
                            >
                              {method.active ? t("deactivate") : t("activate")}
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              className="text-danger hover:bg-danger/10 hover:text-danger"
                              disabled={busyId !== null}
                              onClick={() => void handleDelete(method)}
                            >
                              {t("delete")}
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
