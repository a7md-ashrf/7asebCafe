"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslations } from "use-intl";
import { Alert } from "@/components/ui/alert";
import { AppIcon } from "@/components/ui/app-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Money } from "@/components/ui/money";
import { toast } from "@/components/ui/toaster";
import { catalogApi, type Addon, type AddonGroup } from "@/lib/catalog-api";
import { downloadTextFile } from "@/lib/download-csv";
import { useCatalogErrorMessage } from "@/lib/use-catalog-error";

interface AddonGroupsPanelProps {
  canManage: boolean;
}

interface GroupFormState {
  name: string;
  description: string;
  required: boolean;
  minSelections: string;
  maxSelections: string;
  sortOrder: string;
  active: boolean;
}

interface AddonFormState {
  name: string;
  price: string;
  sortOrder: string;
  active: boolean;
}

const EMPTY_GROUP_FORM: GroupFormState = {
  name: "",
  description: "",
  required: false,
  minSelections: "0",
  maxSelections: "",
  sortOrder: "0",
  active: true,
};

const EMPTY_ADDON_FORM: AddonFormState = {
  name: "",
  price: "0",
  sortOrder: "0",
  active: true,
};

export function AddonGroupsPanel({ canManage }: AddonGroupsPanelProps) {
  const t = useTranslations("catalogPage");
  const common = useTranslations("common");
  const describeError = useCatalogErrorMessage();

  const [groups, setGroups] = useState<AddonGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [groupDialogOpen, setGroupDialogOpen] = useState(false);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [groupForm, setGroupForm] = useState<GroupFormState>(EMPTY_GROUP_FORM);
  const [groupError, setGroupError] = useState<string | null>(null);
  const [savingGroup, setSavingGroup] = useState(false);

  const [addonDialogOpen, setAddonDialogOpen] = useState(false);
  const [addonGroupId, setAddonGroupId] = useState<string | null>(null);
  const [editingAddonId, setEditingAddonId] = useState<string | null>(null);
  const [addonForm, setAddonForm] = useState<AddonFormState>(EMPTY_ADDON_FORM);
  const [addonError, setAddonError] = useState<string | null>(null);
  const [savingAddon, setSavingAddon] = useState(false);

  async function reload(): Promise<void> {
    setGroups(await catalogApi.listAddonGroups());
  }

  useEffect(() => {
    let active = true;
    catalogApi
      .listAddonGroups()
      .then((list) => {
        if (!active) return;
        setGroups(list);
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

  function updateGroupField<K extends keyof GroupFormState>(
    key: K,
    value: GroupFormState[K],
  ): void {
    setGroupForm((previous) => ({ ...previous, [key]: value }));
  }

  function updateAddonField<K extends keyof AddonFormState>(
    key: K,
    value: AddonFormState[K],
  ): void {
    setAddonForm((previous) => ({ ...previous, [key]: value }));
  }

  function openCreateGroup(): void {
    setEditingGroupId(null);
    setGroupForm(EMPTY_GROUP_FORM);
    setGroupError(null);
    setGroupDialogOpen(true);
  }

  function openEditGroup(group: AddonGroup): void {
    setEditingGroupId(group.id);
    setGroupForm({
      name: group.name,
      description: group.description,
      required: group.required,
      minSelections: String(group.minSelections),
      maxSelections: group.maxSelections === null ? "" : String(group.maxSelections),
      sortOrder: String(group.sortOrder),
      active: group.active,
    });
    setGroupError(null);
    setGroupDialogOpen(true);
  }

  async function handleGroupSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSavingGroup(true);
    setGroupError(null);
    try {
      const payload = {
        name: groupForm.name,
        description: groupForm.description,
        required: groupForm.required,
        minSelections: groupForm.minSelections.trim() === "" ? 0 : Number(groupForm.minSelections),
        maxSelections:
          groupForm.maxSelections.trim() === "" ? null : Number(groupForm.maxSelections),
        sortOrder: groupForm.sortOrder.trim() === "" ? 0 : Number(groupForm.sortOrder),
        active: groupForm.active,
      };
      if (editingGroupId) await catalogApi.updateAddonGroup(editingGroupId, payload);
      else await catalogApi.createAddonGroup(payload);
      setGroupDialogOpen(false);
      await reload();
      toast.success(t("actions.saved"));
    } catch (problem) {
      setGroupError(describeError(problem));
    } finally {
      setSavingGroup(false);
    }
  }

  async function removeGroup(group: AddonGroup): Promise<void> {
    if (!window.confirm(t("addons.deleteGroupConfirm"))) return;
    setActionError(null);
    try {
      await catalogApi.deleteAddonGroup(group.id);
      await reload();
    } catch (problem) {
      setActionError(describeError(problem));
    }
  }

  function openCreateAddon(groupId: string): void {
    setAddonGroupId(groupId);
    setEditingAddonId(null);
    setAddonForm(EMPTY_ADDON_FORM);
    setAddonError(null);
    setAddonDialogOpen(true);
  }

  function openEditAddon(groupId: string, addon: Addon): void {
    setAddonGroupId(groupId);
    setEditingAddonId(addon.id);
    setAddonForm({
      name: addon.name,
      price: String(addon.priceMinor / 100),
      sortOrder: String(addon.sortOrder),
      active: addon.active,
    });
    setAddonError(null);
    setAddonDialogOpen(true);
  }

  async function handleAddonSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!addonGroupId) return;
    setSavingAddon(true);
    setAddonError(null);
    try {
      const priceNumber = addonForm.price.trim() === "" ? 0 : Number(addonForm.price);
      const priceMinor = Number.isFinite(priceNumber) ? Math.round(priceNumber * 100) : -1;
      const payload = {
        name: addonForm.name,
        priceMinor,
        sortOrder: addonForm.sortOrder.trim() === "" ? 0 : Number(addonForm.sortOrder),
        active: addonForm.active,
      };
      if (editingAddonId) {
        await catalogApi.updateAddon(addonGroupId, editingAddonId, payload);
      } else {
        await catalogApi.createAddon(addonGroupId, payload);
      }
      setAddonDialogOpen(false);
      await reload();
      toast.success(t("actions.saved"));
    } catch (problem) {
      setAddonError(describeError(problem));
    } finally {
      setSavingAddon(false);
    }
  }

  async function toggleAddon(groupId: string, addon: Addon): Promise<void> {
    setActionError(null);
    try {
      await catalogApi.updateAddon(groupId, addon.id, { active: !addon.active });
      await reload();
    } catch (problem) {
      setActionError(describeError(problem));
    }
  }

  async function removeAddon(groupId: string, addonId: string): Promise<void> {
    if (!window.confirm(t("addons.deleteAddonConfirm"))) return;
    setActionError(null);
    try {
      await catalogApi.deleteAddon(groupId, addonId);
      await reload();
    } catch (problem) {
      setActionError(describeError(problem));
    }
  }

  async function handleExport(): Promise<void> {
    setActionError(null);
    try {
      const file = await catalogApi.exportAddonGroups();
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
      const result = await catalogApi.importAddonGroups(await file.text());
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
          {t("csv.exportAddons")}
        </Button>
        {canManage ? (
          <>
            <Button
              variant="secondary"
              disabled={importing}
              onClick={() => fileInputRef.current?.click()}
            >
              {t("csv.importAddons")}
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
            <Button className="ms-auto" onClick={openCreateGroup}>
              {t("addons.addGroupTitle")}
            </Button>
          </>
        ) : null}
      </div>

      {groups.length === 0 ? (
        <EmptyState icon={<AppIcon name="coins" className="h-5 w-5" />} title={t("addons.empty")} />
      ) : (
        <div className="space-y-4">
          {groups.map((group) => (
            <Card key={group.id}>
              <CardContent className="space-y-4 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-extrabold text-ink">{group.name}</h3>
                      <Badge variant={group.active ? "success" : "neutral"}>
                        {group.active ? t("status.active") : t("status.inactive")}
                      </Badge>
                      {group.required ? (
                        <Badge variant="brand">{t("addons.required")}</Badge>
                      ) : null}
                    </div>
                    {group.description ? (
                      <p className="mt-1 text-sm leading-6 text-muted">{group.description}</p>
                    ) : null}
                    <p className="mt-1 text-xs text-muted">
                      {t("addons.minSelections")}: {group.minSelections} ·{" "}
                      {t("addons.maxSelections")}: {group.maxSelections ?? "∞"}
                    </p>
                  </div>
                  {canManage ? (
                    <div className="flex items-center gap-1.5">
                      <Button size="sm" variant="secondary" onClick={() => openEditGroup(group)}>
                        {t("actions.edit")}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-danger hover:bg-danger/10 hover:text-danger"
                        onClick={() => void removeGroup(group)}
                      >
                        {t("actions.delete")}
                      </Button>
                    </div>
                  ) : null}
                </div>

                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-muted">{t("addons.addonsTitle")}</h4>
                  {group.addons.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-line px-3 py-4 text-center text-xs text-muted">
                      {t("addons.noAddons")}
                    </p>
                  ) : (
                    <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
                      {group.addons.map((addon) => (
                        <li
                          key={addon.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="truncate text-sm font-semibold text-ink">
                              {addon.name}
                            </span>
                            <Money
                              amount={addon.priceMinor / 100}
                              className="text-xs font-semibold text-muted"
                            />
                            <Badge variant={addon.active ? "success" : "neutral"}>
                              {addon.active ? t("status.active") : t("status.inactive")}
                            </Badge>
                          </div>
                          {canManage ? (
                            <div className="flex items-center gap-1.5">
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => openEditAddon(group.id, addon)}
                              >
                                {t("actions.edit")}
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => void toggleAddon(group.id, addon)}
                              >
                                {addon.active ? t("status.inactive") : t("status.active")}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="text-danger hover:bg-danger/10 hover:text-danger"
                                onClick={() => void removeAddon(group.id, addon.id)}
                              >
                                {t("actions.delete")}
                              </Button>
                            </div>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )}
                  {canManage ? (
                    <Button size="sm" variant="secondary" onClick={() => openCreateAddon(group.id)}>
                      {t("addons.addAddon")}
                    </Button>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={groupDialogOpen} onOpenChange={setGroupDialogOpen}>
        <DialogContent closeLabel={common("close")}>
          <form
            className="space-y-4"
            onSubmit={(event) => void handleGroupSubmit(event)}
            noValidate
          >
            <DialogHeader>
              <DialogTitle>
                {editingGroupId ? t("addons.editGroupTitle") : t("addons.addGroupTitle")}
              </DialogTitle>
              <DialogDescription>{t("addons.maxHint")}</DialogDescription>
            </DialogHeader>
            {groupError ? <Alert variant="error">{groupError}</Alert> : null}
            <div className="space-y-2">
              <Label htmlFor="addon-group-name">{t("addons.groupName")}</Label>
              <Input
                id="addon-group-name"
                value={groupForm.name}
                onChange={(event) => updateGroupField("name", event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="addon-group-description">{t("addons.description")}</Label>
              <Input
                id="addon-group-description"
                value={groupForm.description}
                onChange={(event) => updateGroupField("description", event.target.value)}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="addon-group-min">{t("addons.minSelections")}</Label>
                <Input
                  id="addon-group-min"
                  dir="ltr"
                  type="number"
                  min="0"
                  value={groupForm.minSelections}
                  onChange={(event) => updateGroupField("minSelections", event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="addon-group-max">{t("addons.maxSelections")}</Label>
                <Input
                  id="addon-group-max"
                  dir="ltr"
                  type="number"
                  min="0"
                  value={groupForm.maxSelections}
                  onChange={(event) => updateGroupField("maxSelections", event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="addon-group-sort">{t("addons.sortOrder")}</Label>
                <Input
                  id="addon-group-sort"
                  dir="ltr"
                  type="number"
                  min="0"
                  value={groupForm.sortOrder}
                  onChange={(event) => updateGroupField("sortOrder", event.target.value)}
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-5">
              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-ink">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-brand-600"
                  checked={groupForm.required}
                  onChange={(event) => updateGroupField("required", event.target.checked)}
                />
                {t("addons.required")}
              </label>
              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-ink">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-brand-600"
                  checked={groupForm.active}
                  onChange={(event) => updateGroupField("active", event.target.checked)}
                />
                {t("addons.active")}
              </label>
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setGroupDialogOpen(false)}>
                {t("actions.cancel")}
              </Button>
              <Button type="submit" disabled={savingGroup}>
                {t("actions.save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={addonDialogOpen} onOpenChange={setAddonDialogOpen}>
        <DialogContent closeLabel={common("close")}>
          <form
            className="space-y-4"
            onSubmit={(event) => void handleAddonSubmit(event)}
            noValidate
          >
            <DialogHeader>
              <DialogTitle>
                {editingAddonId ? t("addons.editAddonTitle") : t("addons.addAddon")}
              </DialogTitle>
            </DialogHeader>
            {addonError ? <Alert variant="error">{addonError}</Alert> : null}
            <div className="space-y-2">
              <Label htmlFor="addon-name">{t("addons.addonName")}</Label>
              <Input
                id="addon-name"
                value={addonForm.name}
                onChange={(event) => updateAddonField("name", event.target.value)}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="addon-price">{t("addons.addonPrice")}</Label>
                <Input
                  id="addon-price"
                  dir="ltr"
                  type="number"
                  min="0"
                  step="0.01"
                  value={addonForm.price}
                  onChange={(event) => updateAddonField("price", event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="addon-sort">{t("addons.sortOrder")}</Label>
                <Input
                  id="addon-sort"
                  dir="ltr"
                  type="number"
                  min="0"
                  value={addonForm.sortOrder}
                  onChange={(event) => updateAddonField("sortOrder", event.target.value)}
                />
              </div>
            </div>
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-ink">
              <input
                type="checkbox"
                className="h-4 w-4 accent-brand-600"
                checked={addonForm.active}
                onChange={(event) => updateAddonField("active", event.target.checked)}
              />
              {t("addons.active")}
            </label>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setAddonDialogOpen(false)}>
                {t("actions.cancel")}
              </Button>
              <Button type="submit" disabled={savingAddon}>
                {t("actions.save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
