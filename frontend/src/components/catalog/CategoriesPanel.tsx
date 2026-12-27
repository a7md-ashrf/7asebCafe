"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslations } from "use-intl";
import { Alert } from "@/components/ui/alert";
import { AppIcon } from "@/components/ui/app-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "@/components/ui/toaster";
import { catalogApi, type Category } from "@/lib/catalog-api";
import { downloadTextFile } from "@/lib/download-csv";
import { useCatalogErrorMessage } from "@/lib/use-catalog-error";

interface CategoriesPanelProps {
  canManage: boolean;
}

export function CategoriesPanel({ canManage }: CategoriesPanelProps) {
  const t = useTranslations("catalogPage");
  const describeError = useCatalogErrorMessage();
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [newSort, setNewSort] = useState("0");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editSort, setEditSort] = useState("0");
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function reload(): Promise<void> {
    setCategories(await catalogApi.listCategories());
  }

  useEffect(() => {
    let active = true;
    catalogApi
      .listCategories()
      .then((list) => {
        if (!active) return;
        setCategories(list);
        setLoading(false);
      })
      .catch((problem: unknown) => {
        if (!active) return;
        setLoadError(describeError(problem));
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [describeError]);

  async function handleCreate(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setActionError(null);
    try {
      await catalogApi.createCategory({
        name: newName,
        sortOrder: newSort.trim() === "" ? 0 : Number(newSort),
      });
      setNewName("");
      setNewSort("0");
      await reload();
      toast.success(t("actions.saved"));
    } catch (problem) {
      setActionError(describeError(problem));
    }
  }

  function startEdit(category: Category): void {
    setEditingId(category.id);
    setEditName(category.name);
    setEditSort(String(category.sortOrder));
    setActionError(null);
  }

  async function saveEdit(categoryId: string): Promise<void> {
    setActionError(null);
    try {
      await catalogApi.updateCategory(categoryId, {
        name: editName,
        sortOrder: editSort.trim() === "" ? 0 : Number(editSort),
      });
      setEditingId(null);
      await reload();
      toast.success(t("actions.saved"));
    } catch (problem) {
      setActionError(describeError(problem));
    }
  }

  async function toggleActive(category: Category): Promise<void> {
    setActionError(null);
    try {
      await catalogApi.updateCategory(category.id, { active: !category.active });
      await reload();
    } catch (problem) {
      setActionError(describeError(problem));
    }
  }

  async function removeCategory(categoryId: string): Promise<void> {
    if (!window.confirm(t("actions.deleteConfirm"))) return;
    setActionError(null);
    try {
      await catalogApi.deleteCategory(categoryId);
      await reload();
    } catch (problem) {
      setActionError(describeError(problem));
    }
  }

  async function handleExport(): Promise<void> {
    setActionError(null);
    try {
      const file = await catalogApi.exportCategories();
      downloadTextFile(file.fileName, file.csv);
    } catch (problem) {
      setActionError(describeError(problem));
    }
  }

  async function handleImportFile(file: File | undefined): Promise<void> {
    if (!file) return;
    setImporting(true);
    setActionError(null);
    try {
      const result = await catalogApi.importCategories(await file.text());
      toast.success(t("csv.imported", { created: result.created, updated: result.updated }));
      await reload();
    } catch (problem) {
      setActionError(describeError(problem));
    } finally {
      setImporting(false);
    }
  }

  if (loading) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-muted">{t("loading")}</CardContent>
      </Card>
    );
  }

  if (loadError) return <Alert variant="error">{loadError}</Alert>;

  return (
    <div className="space-y-4">
      {actionError ? <Alert variant="error">{actionError}</Alert> : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={() => void handleExport()}>
          {t("csv.exportCategories")}
        </Button>
        {canManage ? (
          <>
            <Button
              variant="secondary"
              disabled={importing}
              onClick={() => fileInputRef.current?.click()}
            >
              {t("csv.importCategories")}
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept="text/csv,.csv"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                void handleImportFile(file);
              }}
            />
          </>
        ) : null}
      </div>

      {canManage ? (
        <Card>
          <CardHeader>
            <CardTitle>{t("categories.addTitle")}</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={(event) => void handleCreate(event)}
              noValidate
            >
              <div className="min-w-56 flex-1 space-y-2">
                <Label htmlFor="category-new-name">{t("categories.name")}</Label>
                <Input
                  id="category-new-name"
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                />
              </div>
              <div className="w-28 space-y-2">
                <Label htmlFor="category-new-sort">{t("categories.sortOrder")}</Label>
                <Input
                  id="category-new-sort"
                  dir="ltr"
                  type="number"
                  min="0"
                  value={newSort}
                  onChange={(event) => setNewSort(event.target.value)}
                />
              </div>
              <Button type="submit">{t("actions.add")}</Button>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {categories.length === 0 ? (
        <EmptyState
          icon={<AppIcon name="tags" className="h-5 w-5" />}
          title={t("categories.empty")}
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("categories.columns.name")}</TableHead>
              <TableHead>{t("categories.columns.sortOrder")}</TableHead>
              <TableHead>{t("categories.columns.active")}</TableHead>
              <TableHead>{t("categories.columns.actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {categories.map((category) => (
              <TableRow key={category.id}>
                <TableCell>
                  {editingId === category.id ? (
                    <Input
                      aria-label={t("categories.name")}
                      value={editName}
                      onChange={(event) => setEditName(event.target.value)}
                      className="max-w-xs"
                    />
                  ) : (
                    <span className="font-semibold text-ink">{category.name}</span>
                  )}
                </TableCell>
                <TableCell>
                  {editingId === category.id ? (
                    <Input
                      aria-label={t("categories.sortOrder")}
                      dir="ltr"
                      type="number"
                      min="0"
                      value={editSort}
                      onChange={(event) => setEditSort(event.target.value)}
                      className="w-24"
                    />
                  ) : (
                    <span className="tabular-nums">{category.sortOrder}</span>
                  )}
                </TableCell>
                <TableCell>
                  <Badge variant={category.active ? "success" : "neutral"}>
                    {category.active ? t("status.active") : t("status.inactive")}
                  </Badge>
                </TableCell>
                <TableCell>
                  {canManage ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {editingId === category.id ? (
                        <>
                          <Button size="sm" onClick={() => void saveEdit(category.id)}>
                            {t("actions.save")}
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => setEditingId(null)}>
                            {t("actions.cancel")}
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button size="sm" variant="secondary" onClick={() => startEdit(category)}>
                            {t("actions.edit")}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void toggleActive(category)}
                          >
                            {category.active ? t("status.inactive") : t("status.active")}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-danger hover:bg-danger/10 hover:text-danger"
                            onClick={() => void removeCategory(category.id)}
                          >
                            {t("actions.delete")}
                          </Button>
                        </>
                      )}
                    </div>
                  ) : (
                    <span className="text-xs text-muted">—</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
