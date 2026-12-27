"use client";

import { useTranslations } from "use-intl";
import { AddonGroupsPanel } from "@/components/catalog/AddonGroupsPanel";
import { CategoriesPanel } from "@/components/catalog/CategoriesPanel";
import { ProductsPanel } from "@/components/catalog/ProductsPanel";
import { AppIcon } from "@/components/ui/app-icon";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/lib/auth-store";

export default function CatalogPage() {
  const t = useTranslations("catalogPage");
  const auth = useAuth();
  const canView = auth.permissions.includes("catalog.view");
  const canManage = auth.permissions.includes("catalog.manage");

  if (!canView) {
    return (
      <EmptyState
        icon={<AppIcon name="lock" className="h-5 w-5" />}
        title={t("accessDeniedTitle")}
        description={t("accessDeniedDescription")}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-black tracking-tight text-ink">{t("title")}</h2>
        <p className="mt-1.5 text-sm leading-6 text-muted">{t("description")}</p>
      </div>

      <Tabs defaultValue="products">
        <TabsList>
          <TabsTrigger value="products">{t("tabs.products")}</TabsTrigger>
          <TabsTrigger value="categories">{t("tabs.categories")}</TabsTrigger>
          <TabsTrigger value="addons">{t("tabs.addons")}</TabsTrigger>
        </TabsList>
        <TabsContent value="products">
          <ProductsPanel canManage={canManage} />
        </TabsContent>
        <TabsContent value="categories">
          <CategoriesPanel canManage={canManage} />
        </TabsContent>
        <TabsContent value="addons">
          <AddonGroupsPanel canManage={canManage} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
