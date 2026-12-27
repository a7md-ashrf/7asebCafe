"use client";

import Image from "next/image";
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
import {
  catalogApi,
  type AddonGroup,
  type Category,
  type Product,
  type ProductListQuery,
  type ProductVariant,
  type VariantPatch,
} from "@/lib/catalog-api";
import { downloadTextFile } from "@/lib/download-csv";
import { useCatalogErrorMessage } from "@/lib/use-catalog-error";

interface ProductsPanelProps {
  canManage: boolean;
}

interface AppliedFilters {
  search: string;
  categoryId: string;
  status: "all" | "active" | "inactive";
}

const INITIAL_FILTERS: AppliedFilters = { search: "", categoryId: "", status: "all" };

function queryFrom(filters: AppliedFilters): ProductListQuery {
  return {
    ...(filters.search ? { search: filters.search } : {}),
    ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
    ...(filters.status === "all" ? {} : { active: filters.status === "active" }),
  };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(String(reader.result ?? "")));
    reader.addEventListener("error", () => reject(new Error("Could not read image file")));
    reader.readAsDataURL(file);
  });
}

interface ProductDialogProps {
  initialProduct: Product | null;
  categories: Category[];
  addonGroups: AddonGroup[];
  canManage: boolean;
  onClose: () => void;
  onCreated: (product: Product) => void;
  onProductUpdated: (product: Product) => void;
}

function ProductDialog({
  initialProduct,
  categories,
  addonGroups,
  canManage,
  onClose,
  onCreated,
  onProductUpdated,
}: ProductDialogProps) {
  const t = useTranslations("catalogPage");
  const common = useTranslations("common");
  const authT = useTranslations("auth");
  const describeError = useCatalogErrorMessage();

  const [product, setProduct] = useState<Product | null>(initialProduct);
  const [name, setName] = useState(initialProduct?.name ?? "");
  const [description, setDescription] = useState(initialProduct?.description ?? "");
  const [sku, setSku] = useState(initialProduct?.sku ?? "");
  const [categoryId, setCategoryId] = useState(initialProduct?.categoryId ?? "none");
  const [price, setPrice] = useState(
    initialProduct ? String(initialProduct.priceMinor / 100) : "0",
  );
  const [sortOrder, setSortOrder] = useState(String(initialProduct?.sortOrder ?? 0));
  const [active, setActive] = useState(initialProduct?.active ?? true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [variantError, setVariantError] = useState<string | null>(null);
  const [variantName, setVariantName] = useState("");
  const [variantPrice, setVariantPrice] = useState("0");
  const [busy, setBusy] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);

  async function handleBasicSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSaving(true);
    setFormError(null);

    const priceNumber = price.trim() === "" ? 0 : Number(price);
    const priceMinor = Number.isFinite(priceNumber) ? Math.round(priceNumber * 100) : -1;
    const payload = {
      name,
      description,
      sku: sku.trim() === "" ? null : sku,
      categoryId: categoryId === "none" ? null : categoryId,
      priceMinor,
      sortOrder: sortOrder.trim() === "" ? 0 : Number(sortOrder),
      active,
    };

    try {
      if (product) {
        const updated = await catalogApi.updateProduct(product.id, payload);
        setProduct(updated);
        onProductUpdated(updated);
        toast.success(t("actions.saved"));
      } else {
        const created = await catalogApi.createProduct(payload);
        toast.success(t("actions.saved"));
        onCreated(created);
      }
    } catch (problem) {
      setFormError(describeError(problem));
    } finally {
      setSaving(false);
    }
  }

  async function refreshProduct(): Promise<void> {
    if (!product) return;
    const updated = await catalogApi.getProduct(product.id);
    setProduct(updated);
    onProductUpdated(updated);
  }

  async function handleImageFile(file: File | undefined): Promise<void> {
    if (!file || !product) return;
    setImageError(null);
    if (file.size > 5 * 1024 * 1024) {
      setImageError(authT("errors.validation"));
      return;
    }

    setBusy(true);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const updated = await catalogApi.setProductImage(product.id, dataUrl);
      setProduct(updated);
      onProductUpdated(updated);
      toast.success(t("actions.saved"));
    } catch (problem) {
      setImageError(describeError(problem));
    } finally {
      setBusy(false);
    }
  }

  async function removeImage(): Promise<void> {
    if (!product) return;
    setBusy(true);
    setImageError(null);
    try {
      const updated = await catalogApi.removeProductImage(product.id);
      setProduct(updated);
      onProductUpdated(updated);
    } catch (problem) {
      setImageError(describeError(problem));
    } finally {
      setBusy(false);
    }
  }

  async function handleAddVariant(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!product) return;
    setVariantError(null);
    setBusy(true);
    try {
      const priceNumber = variantPrice.trim() === "" ? 0 : Number(variantPrice);
      const priceMinor = Number.isFinite(priceNumber) ? Math.round(priceNumber * 100) : -1;
      await catalogApi.createVariant(product.id, { name: variantName, priceMinor });
      setVariantName("");
      setVariantPrice("0");
      await refreshProduct();
    } catch (problem) {
      setVariantError(describeError(problem));
    } finally {
      setBusy(false);
    }
  }

  async function updateVariantLocal(variant: ProductVariant, patch: VariantPatch): Promise<void> {
    if (!product) return;
    setVariantError(null);
    setBusy(true);
    try {
      await catalogApi.updateVariant(product.id, variant.id, patch);
      await refreshProduct();
    } catch (problem) {
      setVariantError(describeError(problem));
    } finally {
      setBusy(false);
    }
  }

  async function deleteVariantLocal(variant: ProductVariant): Promise<void> {
    if (!product) return;
    setVariantError(null);
    setBusy(true);
    try {
      await catalogApi.deleteVariant(product.id, variant.id);
      await refreshProduct();
    } catch (problem) {
      setVariantError(describeError(problem));
    } finally {
      setBusy(false);
    }
  }

  async function toggleAddonGroup(groupId: string, checked: boolean): Promise<void> {
    if (!product) return;
    setFormError(null);
    setBusy(true);
    const nextIds = checked
      ? [...product.addonGroupIds, groupId]
      : product.addonGroupIds.filter((id) => id !== groupId);
    try {
      const updated = await catalogApi.setProductAddonGroups(product.id, nextIds);
      setProduct(updated);
      onProductUpdated(updated);
    } catch (problem) {
      setFormError(describeError(problem));
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogContent closeLabel={common("close")} className="max-w-3xl">
      <div className="space-y-5">
        <DialogHeader>
          <DialogTitle>{product ? t("products.editTitle") : t("products.addTitle")}</DialogTitle>
          <DialogDescription>{t("products.dialogHint")}</DialogDescription>
        </DialogHeader>

        {formError ? <Alert variant="error">{formError}</Alert> : null}

        <form className="space-y-4" onSubmit={(event) => void handleBasicSubmit(event)} noValidate>
          <div className="space-y-2">
            <Label htmlFor="product-name">{t("products.fields.name")}</Label>
            <Input
              id="product-name"
              value={name}
              disabled={saving}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="product-description">{t("products.fields.description")}</Label>
            <Input
              id="product-description"
              value={description}
              disabled={saving}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="product-sku">{t("products.fields.sku")}</Label>
              <Input
                id="product-sku"
                dir="ltr"
                value={sku}
                disabled={saving}
                onChange={(event) => setSku(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="product-category">{t("products.fields.category")}</Label>
              <Select value={categoryId} disabled={saving} onValueChange={setCategoryId}>
                <SelectTrigger id="product-category">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("products.fields.noCategory")}</SelectItem>
                  {categories.map((category) => (
                    <SelectItem key={category.id} value={category.id}>
                      {category.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="product-price">{t("products.fields.price")}</Label>
              <Input
                id="product-price"
                dir="ltr"
                type="number"
                min="0"
                step="0.01"
                value={price}
                disabled={saving}
                onChange={(event) => setPrice(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="product-sort">{t("products.fields.sortOrder")}</Label>
              <Input
                id="product-sort"
                dir="ltr"
                type="number"
                min="0"
                value={sortOrder}
                disabled={saving}
                onChange={(event) => setSortOrder(event.target.value)}
              />
            </div>
          </div>
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-ink">
            <input
              type="checkbox"
              className="h-4 w-4 accent-brand-600"
              checked={active}
              disabled={saving}
              onChange={(event) => setActive(event.target.checked)}
            />
            {t("products.fields.active")}
          </label>
          <div className="flex justify-end">
            <Button type="submit" disabled={saving || !canManage}>
              {t("actions.save")}
            </Button>
          </div>
        </form>

        {product ? (
          <div className="space-y-6 border-t border-line pt-5">
            <section className="space-y-3">
              <h3 className="text-sm font-extrabold text-ink">{t("products.fields.image")}</h3>
              {imageError ? <Alert variant="error">{imageError}</Alert> : null}
              <div className="flex flex-wrap items-center gap-4">
                {product.imageUrl ? (
                  <Image
                    src={product.imageUrl}
                    alt={product.name}
                    width={128}
                    height={128}
                    unoptimized
                    className="h-24 w-24 rounded-2xl border border-line object-cover"
                  />
                ) : (
                  <div className="flex h-24 w-24 items-center justify-center rounded-2xl border border-dashed border-line bg-surface-2 text-muted">
                    <AppIcon name="package" className="h-6 w-6" />
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    disabled={busy || !canManage}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      void handleImageFile(file);
                    }}
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy || !canManage}
                    onClick={() => imageInputRef.current?.click()}
                  >
                    {t("products.fields.uploadImage")}
                  </Button>
                  {product.imageUrl ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy || !canManage}
                      onClick={() => void removeImage()}
                    >
                      {t("products.fields.removeImage")}
                    </Button>
                  ) : null}
                </div>
              </div>
            </section>

            <section className="space-y-3">
              <h3 className="text-sm font-extrabold text-ink">
                {t("products.fields.addonGroups")}
              </h3>
              {addonGroups.length === 0 ? (
                <p className="text-xs text-muted">{t("products.fields.noAddonGroups")}</p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {addonGroups.map((group) => (
                    <label
                      key={group.id}
                      className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface-2/50 px-3 py-2 text-sm font-semibold text-ink"
                    >
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-brand-600"
                        checked={product.addonGroupIds.includes(group.id)}
                        disabled={busy || !canManage}
                        onChange={(event) => void toggleAddonGroup(group.id, event.target.checked)}
                      />
                      <span>{group.name}</span>
                    </label>
                  ))}
                </div>
              )}
            </section>

            <section className="space-y-3">
              <h3 className="text-sm font-extrabold text-ink">{t("products.fields.variants")}</h3>
              {variantError ? <Alert variant="error">{variantError}</Alert> : null}
              {product.variants.length === 0 ? (
                <p className="text-xs text-muted">{t("products.fields.noVariants")}</p>
              ) : (
                <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
                  {product.variants.map((variant) => (
                    <li
                      key={variant.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-ink">{variant.name}</span>
                        <Money
                          amount={variant.priceMinor / 100}
                          className="text-xs font-semibold text-muted"
                        />
                        <Badge variant={variant.active ? "success" : "neutral"}>
                          {variant.active ? t("status.active") : t("status.inactive")}
                        </Badge>
                      </div>
                      {canManage ? (
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() =>
                              void updateVariantLocal(variant, { active: !variant.active })
                            }
                          >
                            {variant.active ? t("status.inactive") : t("status.active")}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-danger hover:bg-danger/10 hover:text-danger"
                            disabled={busy}
                            onClick={() => void deleteVariantLocal(variant)}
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
                <form
                  className="flex flex-wrap items-end gap-2"
                  onSubmit={(event) => void handleAddVariant(event)}
                >
                  <div className="min-w-40 flex-1 space-y-1.5">
                    <Label htmlFor="variant-name">{t("products.fields.variantName")}</Label>
                    <Input
                      id="variant-name"
                      value={variantName}
                      disabled={busy}
                      onChange={(event) => setVariantName(event.target.value)}
                    />
                  </div>
                  <div className="w-32 space-y-1.5">
                    <Label htmlFor="variant-price">{t("products.fields.variantPrice")}</Label>
                    <Input
                      id="variant-price"
                      dir="ltr"
                      type="number"
                      min="0"
                      step="0.01"
                      value={variantPrice}
                      disabled={busy}
                      onChange={(event) => setVariantPrice(event.target.value)}
                    />
                  </div>
                  <Button type="submit" size="sm" variant="secondary" disabled={busy}>
                    {t("products.fields.addVariant")}
                  </Button>
                </form>
              ) : null}
            </section>
          </div>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose}>
            {t("actions.cancel")}
          </Button>
        </DialogFooter>
      </div>
    </DialogContent>
  );
}

export function ProductsPanel({ canManage }: ProductsPanelProps) {
  const t = useTranslations("catalogPage");
  const describeError = useCatalogErrorMessage();

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [addonGroups, setAddonGroups] = useState<AddonGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const [searchInput, setSearchInput] = useState("");
  const [categoryInput, setCategoryInput] = useState("all");
  const [statusInput, setStatusInput] = useState<"all" | "active" | "inactive">("all");
  const [appliedFilters, setAppliedFilters] = useState<AppliedFilters>(INITIAL_FILTERS);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogSeed, setDialogSeed] = useState<Product | null>(null);
  const [dialogKey, setDialogKey] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      catalogApi.listProducts(queryFrom(appliedFilters)),
      catalogApi.listCategories(),
      catalogApi.listAddonGroups(),
    ])
      .then(([loadedProducts, loadedCategories, loadedGroups]) => {
        if (!active) return;
        setProducts(loadedProducts);
        setCategories(loadedCategories);
        setAddonGroups(loadedGroups);
        setLoadError(null);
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
  }, [appliedFilters, describeError]);

  async function reloadCatalog(): Promise<void> {
    try {
      const [loadedProducts, loadedCategories, loadedGroups] = await Promise.all([
        catalogApi.listProducts(queryFrom(appliedFilters)),
        catalogApi.listCategories(),
        catalogApi.listAddonGroups(),
      ]);
      setProducts(loadedProducts);
      setCategories(loadedCategories);
      setAddonGroups(loadedGroups);
      setActionError(null);
    } catch (problem) {
      setActionError(describeError(problem));
    }
  }

  function openCreate(): void {
    setDialogSeed(null);
    setDialogKey((value) => value + 1);
    setDialogOpen(true);
  }

  function openEdit(product: Product): void {
    setDialogSeed(product);
    setDialogKey((value) => value + 1);
    setDialogOpen(true);
  }

  function applyFilters(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setAppliedFilters({
      search: searchInput.trim(),
      categoryId: categoryInput === "all" ? "" : categoryInput,
      status: statusInput,
    });
  }

  function handleProductUpdated(updated: Product): void {
    setProducts((previous) =>
      previous.map((product) => (product.id === updated.id ? updated : product)),
    );
  }

  async function removeProduct(product: Product): Promise<void> {
    if (!window.confirm(t("actions.deleteConfirm"))) return;
    setActionError(null);
    try {
      await catalogApi.deleteProduct(product.id);
      await reloadCatalog();
    } catch (problem) {
      setActionError(describeError(problem));
    }
  }

  async function handleExport(): Promise<void> {
    setActionError(null);
    try {
      const file = await catalogApi.exportProducts();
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
      const result = await catalogApi.importProducts(await file.text());
      toast.success(t("csv.imported", { created: result.created, updated: result.updated }));
      await reloadCatalog();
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

  const categoryNames = new Map(categories.map((category) => [category.id, category.name]));

  return (
    <div className="space-y-4">
      {actionError ? <Alert variant="error">{actionError}</Alert> : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={() => void handleExport()}>
          {t("csv.exportProducts")}
        </Button>
        {canManage ? (
          <>
            <Button
              variant="secondary"
              disabled={importing}
              onClick={() => fileInputRef.current?.click()}
            >
              {t("csv.importProducts")}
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
            <Button className="ms-auto" onClick={openCreate}>
              {t("products.addTitle")}
            </Button>
          </>
        ) : null}
      </div>

      <Card>
        <CardContent className="p-4">
          <form className="flex flex-wrap items-end gap-3" onSubmit={applyFilters}>
            <div className="min-w-56 flex-1 space-y-1.5">
              <Label htmlFor="product-search">{t("products.searchPlaceholder")}</Label>
              <Input
                id="product-search"
                value={searchInput}
                placeholder={t("products.searchPlaceholder")}
                onChange={(event) => setSearchInput(event.target.value)}
              />
            </div>
            <div className="w-48 space-y-1.5">
              <Label htmlFor="product-category-filter">{t("products.fields.category")}</Label>
              <Select value={categoryInput} onValueChange={setCategoryInput}>
                <SelectTrigger id="product-category-filter">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("products.allCategories")}</SelectItem>
                  {categories.map((category) => (
                    <SelectItem key={category.id} value={category.id}>
                      {category.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-40 space-y-1.5">
              <Label htmlFor="product-status-filter">{t("products.columns.status")}</Label>
              <Select
                value={statusInput}
                onValueChange={(value) => setStatusInput(value as AppliedFilters["status"])}
              >
                <SelectTrigger id="product-status-filter">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("products.allStatuses")}</SelectItem>
                  <SelectItem value="active">{t("status.active")}</SelectItem>
                  <SelectItem value="inactive">{t("status.inactive")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button type="submit" variant="secondary">
              {t("products.applyFilters")}
            </Button>
          </form>
        </CardContent>
      </Card>

      {products.length === 0 ? (
        <EmptyState
          icon={<AppIcon name="shopping-cart" className="h-5 w-5" />}
          title={t("products.empty")}
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("products.columns.product")}</TableHead>
              <TableHead>{t("products.columns.category")}</TableHead>
              <TableHead>{t("products.columns.price")}</TableHead>
              <TableHead>{t("products.columns.status")}</TableHead>
              <TableHead>{t("products.columns.actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {products.map((product) => (
              <TableRow key={product.id}>
                <TableCell>
                  <div className="flex items-center gap-3">
                    {product.imageUrl ? (
                      <Image
                        src={product.imageUrl}
                        alt=""
                        width={44}
                        height={44}
                        unoptimized
                        className="h-11 w-11 rounded-xl border border-line object-cover"
                      />
                    ) : (
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface-2 text-muted">
                        <AppIcon name="package" className="h-4 w-4" />
                      </div>
                    )}
                    <div>
                      <p className="font-semibold text-ink">{product.name}</p>
                      {product.sku ? (
                        <p className="text-xs text-muted" dir="ltr">
                          {product.sku}
                        </p>
                      ) : null}
                    </div>
                  </div>
                </TableCell>
                <TableCell className="text-sm text-muted">
                  {product.categoryId ? (categoryNames.get(product.categoryId) ?? "—") : "—"}
                </TableCell>
                <TableCell>
                  <Money amount={product.priceMinor / 100} className="font-semibold text-ink" />
                </TableCell>
                <TableCell>
                  <Badge variant={product.active ? "success" : "neutral"}>
                    {product.active ? t("status.active") : t("status.inactive")}
                  </Badge>
                </TableCell>
                <TableCell>
                  {canManage ? (
                    <div className="flex items-center gap-1.5">
                      <Button size="sm" variant="secondary" onClick={() => openEdit(product)}>
                        {t("actions.edit")}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-danger hover:bg-danger/10 hover:text-danger"
                        onClick={() => void removeProduct(product)}
                      >
                        {t("actions.delete")}
                      </Button>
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

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        {dialogOpen ? (
          <ProductDialog
            key={dialogKey}
            initialProduct={dialogSeed}
            categories={categories}
            addonGroups={addonGroups}
            canManage={canManage}
            onClose={() => setDialogOpen(false)}
            onCreated={() => {
              setDialogOpen(false);
              void reloadCatalog();
            }}
            onProductUpdated={handleProductUpdated}
          />
        ) : null}
      </Dialog>
    </div>
  );
}
