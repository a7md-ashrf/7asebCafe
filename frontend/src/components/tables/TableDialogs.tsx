"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "use-intl";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { DiningTable, Floor } from "@/lib/tables-api";

export interface FloorFormValues {
  name: string;
  sortOrder: number;
}

export interface TableFormValues {
  floorId: string;
  name: string;
  seats: number;
  sortOrder: number;
  active: boolean;
}

function parseNonNegativeInteger(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) && value <= 1_000_000 ? value : null;
}

interface FloorDialogProps {
  floor: Floor | null;
  onClose: () => void;
  onSubmit: (values: FloorFormValues) => Promise<string | null>;
}

export function FloorDialog({ floor, onClose, onSubmit }: FloorDialogProps) {
  const t = useTranslations("tablesPage");
  const common = useTranslations("common");
  const [name, setName] = useState(floor?.name ?? "");
  const [sortOrder, setSortOrder] = useState(String(floor?.sortOrder ?? 0));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (saving) return;
    setError(null);
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 60) {
      setError(t("invalidName"));
      return;
    }
    const parsedSort = parseNonNegativeInteger(sortOrder);
    if (parsedSort === null) {
      setError(t("invalidOrder"));
      return;
    }
    setSaving(true);
    try {
      const failure = await onSubmit({ name: trimmed, sortOrder: parsedSort });
      if (failure) {
        setError(failure);
        return;
      }
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !saving) onClose();
      }}
    >
      <DialogContent closeLabel={common("close")}>
        <DialogHeader>
          <DialogTitle>{floor ? t("editFloor") : t("addFloor")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)} noValidate>
          {error ? <Alert variant="error">{error}</Alert> : null}
          <div className="space-y-2">
            <Label htmlFor="floor-name">{t("floorName")}</Label>
            <Input
              id="floor-name"
              maxLength={60}
              value={name}
              disabled={saving}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="max-w-40 space-y-2">
            <Label htmlFor="floor-sort">{t("sortOrder")}</Label>
            <Input
              id="floor-sort"
              dir="ltr"
              type="number"
              min="0"
              value={sortOrder}
              disabled={saving}
              onChange={(event) => setSortOrder(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={onClose} disabled={saving}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? t("saving") : t("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface TableDialogProps {
  table: DiningTable | null;
  floors: Floor[];
  onClose: () => void;
  onSubmit: (values: TableFormValues) => Promise<string | null>;
}

export function TableDialog({ table, floors, onClose, onSubmit }: TableDialogProps) {
  const t = useTranslations("tablesPage");
  const common = useTranslations("common");
  const [floorId, setFloorId] = useState(table?.floorId ?? floors[0]?.id ?? "");
  const [name, setName] = useState(table?.name ?? "");
  const [seats, setSeats] = useState(String(table?.seats ?? 4));
  const [sortOrder, setSortOrder] = useState(String(table?.sortOrder ?? 0));
  const [active, setActive] = useState(table?.active ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (saving) return;
    setError(null);
    if (!floors.some((floor) => floor.id === floorId)) {
      setError(t("invalidName"));
      return;
    }
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 60) {
      setError(t("invalidName"));
      return;
    }
    const seatsNumber = Number(seats.trim() === "" ? "0" : seats);
    if (!Number.isInteger(seatsNumber) || seatsNumber < 0 || seatsNumber > 99) {
      setError(t("invalidSeats"));
      return;
    }
    const parsedSort = parseNonNegativeInteger(sortOrder);
    if (parsedSort === null) {
      setError(t("invalidOrder"));
      return;
    }
    setSaving(true);
    try {
      const failure = await onSubmit({
        floorId,
        name: trimmed,
        seats: seatsNumber,
        sortOrder: parsedSort,
        active,
      });
      if (failure) {
        setError(failure);
        return;
      }
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !saving) onClose();
      }}
    >
      <DialogContent closeLabel={common("close")}>
        <DialogHeader>
          <DialogTitle>{table ? t("editTable") : t("addTable")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)} noValidate>
          {error ? <Alert variant="error">{error}</Alert> : null}
          <div className="space-y-2">
            <Label htmlFor="table-floor">{t("floor")}</Label>
            <Select value={floorId} onValueChange={setFloorId}>
              <SelectTrigger id="table-floor">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {floors.map((floor) => (
                  <SelectItem key={floor.id} value={floor.id}>
                    {floor.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="table-name">{t("tableName")}</Label>
            <Input
              id="table-name"
              maxLength={60}
              value={name}
              disabled={saving}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="table-seats">{t("seats")}</Label>
              <Input
                id="table-seats"
                dir="ltr"
                type="number"
                min="0"
                max="99"
                value={seats}
                disabled={saving}
                onChange={(event) => setSeats(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="table-sort">{t("sortOrder")}</Label>
              <Input
                id="table-sort"
                dir="ltr"
                type="number"
                min="0"
                value={sortOrder}
                disabled={saving}
                onChange={(event) => setSortOrder(event.target.value)}
              />
            </div>
          </div>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold text-ink">
            <input
              type="checkbox"
              className="h-4 w-4 accent-brand-600"
              checked={active}
              disabled={saving}
              onChange={(event) => setActive(event.target.checked)}
            />
            {t("active")}
          </label>
          <p className="text-xs text-muted">{t("activeHint")}</p>
          <DialogFooter>
            <Button variant="secondary" onClick={onClose} disabled={saving}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? t("saving") : t("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
