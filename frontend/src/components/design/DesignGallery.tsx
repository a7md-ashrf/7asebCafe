"use client";

import { Inbox, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslations } from "use-intl";
import { AppIcon } from "@/components/ui/app-icon";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toaster";
import { usePreferences } from "@/lib/preferences";
import { BRAND_PALETTE, SEMANTIC_PALETTE, type PaletteSwatch } from "@/lib/theme-palette";
import { cn } from "@/lib/utils";

const ORDER_ROWS = [
  { id: "#1048", customer: "Nour", status: "paid", total: 184.5 },
  { id: "#1049", customer: "Karim", status: "open", total: 92 },
  { id: "#1050", customer: "Salma", status: "ready", total: 310.25 },
] as const;

function GallerySection({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-extrabold text-ink">{title}</h2>
        <p className="mt-1 text-sm leading-6 text-muted">{description}</p>
      </div>
      {children}
    </section>
  );
}

function SwatchCard({ swatch }: { swatch: PaletteSwatch }) {
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-brand-card">
      <div className={cn("h-16 border-b border-line", swatch.className)} />
      <div className="p-2.5">
        <p className="text-[11px] font-semibold text-ink" dir="ltr">
          {swatch.token}
        </p>
        {swatch.hex ? (
          <p className="text-[11px] text-muted" dir="ltr">
            {swatch.hex}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function ColorSection() {
  const t = useTranslations("design");

  return (
    <GallerySection title={t("colors.title")} description={t("colors.description")}>
      <div className="space-y-5">
        <div>
          <h3 className="mb-2 text-sm font-bold text-ink">{t("colors.brand")}</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {BRAND_PALETTE.map((swatch) => (
              <SwatchCard key={swatch.token} swatch={swatch} />
            ))}
          </div>
        </div>
        <div>
          <h3 className="mb-2 text-sm font-bold text-ink">{t("colors.semantic")}</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {SEMANTIC_PALETTE.map((swatch) => (
              <SwatchCard key={swatch.token} swatch={swatch} />
            ))}
          </div>
        </div>
      </div>
    </GallerySection>
  );
}

function TypographySection() {
  const t = useTranslations("design");

  return (
    <GallerySection title={t("typography.title")} description={t("typography.description")}>
      <Card>
        <CardContent className="space-y-4 p-5">
          <p className="text-3xl font-black tracking-tight text-ink">{t("typography.display")}</p>
          <p className="text-xl font-extrabold text-ink">{t("typography.heading")}</p>
          <p className="max-w-2xl text-sm leading-7 text-ink">{t("typography.body")}</p>
          <p className="text-sm text-muted">{t("typography.muted")}</p>
          <div className="flex flex-wrap items-center gap-4 border-t border-line pt-4">
            <span className="text-xs font-semibold text-muted">{t("typography.money")}</span>
            <Money amount={1250.5} currency="EGP" className="text-2xl font-extrabold text-ink" />
            <Money amount={48} currency="USD" className="text-base font-semibold text-muted" />
          </div>
        </CardContent>
      </Card>
    </GallerySection>
  );
}

function FieldPreviews() {
  const t = useTranslations("design");

  return (
    <div className="grid gap-5 md:grid-cols-2">
      <div className="space-y-2">
        <Label htmlFor="design-product-name">{t("controls.inputLabel")}</Label>
        <Input id="design-product-name" placeholder={t("controls.inputPlaceholder")} />
        <p className="text-xs text-muted">{t("controls.inputHelp")}</p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="design-price">{t("controls.inputInvalidLabel")}</Label>
        <Input
          id="design-price"
          invalid
          defaultValue={t("controls.inputInvalid")}
          aria-describedby="design-price-error"
        />
        <p id="design-price-error" className="text-xs font-semibold text-danger">
          {t("controls.inputInvalidMessage")}
        </p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="design-sku">{t("controls.inputDisabledLabel")}</Label>
        <Input id="design-sku" disabled defaultValue={t("controls.inputDisabled")} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="design-currency">{t("controls.selectLabel")}</Label>
        <Select defaultValue="EGP">
          <SelectTrigger id="design-currency">
            <SelectValue placeholder={t("controls.selectPlaceholder")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="EGP">{t("controls.selectOption1")}</SelectItem>
            <SelectItem value="SAR">{t("controls.selectOption2")}</SelectItem>
            <SelectItem value="USD">{t("controls.selectOption3")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}

function ControlsSection() {
  const t = useTranslations("design");
  const common = useTranslations("common");

  return (
    <GallerySection title={t("controls.title")} description={t("controls.description")}>
      <Card>
        <CardContent className="space-y-6 p-5">
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-ink">{t("controls.buttons")}</h3>
            <div className="flex flex-wrap items-center gap-2">
              <Button>{common("confirm")}</Button>
              <Button variant="secondary">{common("save")}</Button>
              <Button variant="outline">{common("cancel")}</Button>
              <Button variant="ghost">{t("controls.buttons")}</Button>
              <Button variant="danger">{common("close")}</Button>
              <Button size="sm" variant="secondary">
                {t("controls.buttons")}
              </Button>
              <Button size="lg">
                <AppIcon name="check" />
                {common("confirm")}
              </Button>
              <Button size="icon" variant="secondary" aria-label={t("controls.buttons")}>
                <Plus className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button disabled>{common("save")}</Button>
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-bold text-ink">{t("controls.badges")}</h3>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="neutral">{common("cancel")}</Badge>
              <Badge variant="brand">{common("confirm")}</Badge>
              <Badge variant="success">{t("surfaces.statusPaid")}</Badge>
              <Badge variant="warning">{t("surfaces.statusOpen")}</Badge>
              <Badge variant="danger">{t("surfaces.statusOpen")}</Badge>
              <Badge variant="outline">{t("surfaces.statusReady")}</Badge>
            </div>
          </div>

          <FieldPreviews />

          <div className="space-y-3">
            <Tabs defaultValue="overview">
              <TabsList>
                <TabsTrigger value="overview">{t("controls.tab1")}</TabsTrigger>
                <TabsTrigger value="details">{t("controls.tab2")}</TabsTrigger>
              </TabsList>
              <TabsContent value="overview">
                <p className="text-sm leading-7 text-muted">{t("controls.tab1Content")}</p>
              </TabsContent>
              <TabsContent value="details">
                <p className="text-sm leading-7 text-muted">{t("controls.tab2Content")}</p>
              </TabsContent>
            </Tabs>
          </div>
        </CardContent>
      </Card>
    </GallerySection>
  );
}

function statusVariant(status: string) {
  if (status === "paid") return "success" as const;
  if (status === "ready") return "brand" as const;
  return "warning" as const;
}

function SurfacesSection() {
  const t = useTranslations("design");

  const statusLabel = (status: string) => {
    if (status === "paid") return t("surfaces.statusPaid");
    if (status === "ready") return t("surfaces.statusReady");
    return t("surfaces.statusOpen");
  };

  return (
    <GallerySection title={t("surfaces.title")} description={t("surfaces.description")}>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.4fr)]">
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>{t("surfaces.cardTitle")}</CardTitle>
              <CardDescription>{t("surfaces.cardDescription")}</CardDescription>
            </CardHeader>
            <CardContent>
              <Money amount={2450} currency="EGP" className="text-2xl font-extrabold text-ink" />
            </CardContent>
            <CardFooter>
              <Button variant="secondary">{t("surfaces.cardAction")}</Button>
            </CardFooter>
          </Card>
          <EmptyState
            icon={<Inbox className="h-5 w-5" aria-hidden="true" />}
            title={t("surfaces.emptyTitle")}
            description={t("surfaces.emptyDescription")}
            action={<Button>{t("surfaces.emptyAction")}</Button>}
          />
        </div>

        <div className="space-y-3">
          <h3 className="text-sm font-bold text-ink">{t("surfaces.tableTitle")}</h3>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("surfaces.columnOrder")}</TableHead>
                <TableHead>{t("surfaces.columnCustomer")}</TableHead>
                <TableHead>{t("surfaces.columnStatus")}</TableHead>
                <TableHead>{t("surfaces.columnTotal")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ORDER_ROWS.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="font-semibold" dir="ltr">
                    {row.id}
                  </TableCell>
                  <TableCell dir="ltr">{row.customer}</TableCell>
                  <TableCell>
                    <Badge variant={statusVariant(row.status)}>{statusLabel(row.status)}</Badge>
                  </TableCell>
                  <TableCell>
                    <Money amount={row.total} currency="EGP" className="font-semibold" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </GallerySection>
  );
}

function OverlaysSection() {
  const t = useTranslations("design");
  const common = useTranslations("common");

  return (
    <GallerySection title={t("overlays.title")} description={t("overlays.description")}>
      <Card>
        <CardContent className="flex flex-wrap items-center gap-2 p-5">
          <Dialog>
            <DialogTrigger className={buttonVariants({ variant: "primary" })}>
              {t("overlays.dialogTrigger")}
            </DialogTrigger>
            <DialogContent closeLabel={common("close")}>
              <DialogHeader>
                <DialogTitle>{t("overlays.dialogTitle")}</DialogTitle>
                <DialogDescription>{t("overlays.dialogDescription")}</DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose className={buttonVariants({ variant: "secondary" })}>
                  {common("cancel")}
                </DialogClose>
                <DialogClose className={buttonVariants({ variant: "primary" })}>
                  {t("overlays.dialogConfirm")}
                </DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <Drawer>
            <DrawerTrigger className={buttonVariants({ variant: "secondary" })}>
              {t("overlays.drawerTrigger")}
            </DrawerTrigger>
            <DrawerContent closeLabel={t("overlays.drawerClose")}>
              <DrawerHeader>
                <DrawerTitle>{t("overlays.drawerTitle")}</DrawerTitle>
                <DrawerDescription>{t("overlays.drawerDescription")}</DrawerDescription>
              </DrawerHeader>
              <div className="space-y-2">
                <Badge variant="brand">{t("surfaces.statusReady")}</Badge>
                <p className="text-sm leading-7 text-muted">{t("surfaces.emptyDescription")}</p>
              </div>
              <DrawerFooter>
                <DrawerClose className={buttonVariants({ variant: "secondary" })}>
                  {common("close")}
                </DrawerClose>
              </DrawerFooter>
            </DrawerContent>
          </Drawer>

          <Button
            variant="outline"
            onClick={() => {
              toast.success(t("overlays.toastSaved"));
            }}
          >
            {t("overlays.toastSuccessTrigger")}
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              toast.error(t("overlays.toastFailed"));
            }}
          >
            {t("overlays.toastErrorTrigger")}
          </Button>
        </CardContent>
      </Card>
    </GallerySection>
  );
}

export function DesignGallery() {
  const t = useTranslations("design");
  const { theme, locale } = usePreferences();

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Badge variant="brand">{t("internalNote")}</Badge>
          <h2 className="mt-3 text-2xl font-black tracking-tight text-ink sm:text-3xl">
            {t("title")}
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-7 text-muted">{t("description")}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" dir="ltr">
            {theme}
          </Badge>
          <Badge variant="outline" dir="ltr">
            {locale}
          </Badge>
        </div>
      </header>

      <ColorSection />
      <TypographySection />
      <ControlsSection />
      <SurfacesSection />
      <OverlaysSection />
    </div>
  );
}
