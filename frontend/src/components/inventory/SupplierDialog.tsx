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
import type { Supplier, SupplierInput } from "@/lib/inventory-api";

interface SupplierDialogProps {
  supplier: Supplier | null;
  onClose: () => void;
  onSubmit: (values: SupplierInput) => Promise<string | null>;
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function SupplierDialog({ supplier, onClose, onSubmit }: SupplierDialogProps) {
  const t = useTranslations("inventoryPage");
  const common = useTranslations("common");
  const [name, setName] = useState(supplier?.name ?? "");
  const [contactName, setContactName] = useState(supplier?.contactName ?? "");
  const [phone, setPhone] = useState(supplier?.phone ?? "");
  const [email, setEmail] = useState(supplier?.email ?? "");
  const [notes, setNotes] = useState(supplier?.notes ?? "");
  const [active, setActive] = useState(supplier?.active ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (saving) return;
    setError(null);
    const trimmedName = name.trim();
    if (trimmedName.length < 1 || trimmedName.length > 80) {
      setError(t("supplierDialog.invalidName"));
      return;
    }
    const trimmedContact = contactName.trim();
    if (trimmedContact.length > 80) {
      setError(t("supplierDialog.invalidContact"));
      return;
    }
    const trimmedPhone = phone.trim();
    if (trimmedPhone.length > 40) {
      setError(t("supplierDialog.invalidPhone"));
      return;
    }
    const trimmedEmail = email.trim();
    if (trimmedEmail.length > 120 || (trimmedEmail && !isValidEmail(trimmedEmail))) {
      setError(t("supplierDialog.invalidEmail"));
      return;
    }
    const trimmedNotes = notes.trim();
    if (trimmedNotes.length > 500) {
      setError(t("supplierDialog.invalidNotes"));
      return;
    }
    setSaving(true);
    try {
      const failure = await onSubmit({
        name: trimmedName,
        contactName: trimmedContact,
        phone: trimmedPhone,
        email: trimmedEmail,
        notes: trimmedNotes,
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
      <DialogContent closeLabel={common("close")} className="max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {supplier ? t("supplierDialog.editTitle") : t("supplierDialog.addTitle")}
          </DialogTitle>
          <DialogDescription>{t("supplierDialog.description")}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)} noValidate>
          {error ? <Alert variant="error">{error}</Alert> : null}
          <div className="space-y-2">
            <Label htmlFor="supplier-name">{t("supplierDialog.name")}</Label>
            <Input
              id="supplier-name"
              maxLength={80}
              value={name}
              disabled={saving}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="supplier-contact">{t("supplierDialog.contactName")}</Label>
              <Input
                id="supplier-contact"
                maxLength={80}
                value={contactName}
                disabled={saving}
                onChange={(event) => setContactName(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="supplier-phone">{t("supplierDialog.phone")}</Label>
              <Input
                id="supplier-phone"
                dir="ltr"
                maxLength={40}
                value={phone}
                disabled={saving}
                onChange={(event) => setPhone(event.target.value)}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="supplier-email">{t("supplierDialog.email")}</Label>
            <Input
              id="supplier-email"
              dir="ltr"
              type="email"
              maxLength={120}
              value={email}
              disabled={saving}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="supplier-notes">{t("supplierDialog.notes")}</Label>
            <textarea
              id="supplier-notes"
              rows={3}
              maxLength={500}
              value={notes}
              disabled={saving}
              onChange={(event) => setNotes(event.target.value)}
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink shadow-sm transition-colors placeholder:text-muted/70 hover:border-line-strong focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40 disabled:opacity-70"
            />
          </div>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold text-ink">
            <input
              type="checkbox"
              className="h-4 w-4 accent-brand-600"
              checked={active}
              disabled={saving}
              onChange={(event) => setActive(event.target.checked)}
            />
            {t("supplierDialog.active")}
          </label>
          <DialogFooter>
            <Button variant="secondary" onClick={onClose} disabled={saving}>
              {common("cancel")}
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? t("saving") : common("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
