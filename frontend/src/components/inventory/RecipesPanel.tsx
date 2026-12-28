"use client";

import { useTranslations } from "use-intl";
import { AppIcon } from "@/components/ui/app-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ProductRecipe } from "@/lib/inventory-api";
import { formatQuantityMilli } from "@/lib/inventory-format";

interface RecipesPanelProps {
  recipes: ProductRecipe[];
  canManage: boolean;
  onAdd: () => void;
  onEdit: (recipe: ProductRecipe) => void;
}

export function RecipesPanel({ recipes, canManage, onAdd, onEdit }: RecipesPanelProps) {
  const t = useTranslations("inventoryPage");

  if (recipes.length === 0) {
    return (
      <EmptyState
        icon={<AppIcon name="receipt" className="h-5 w-5" />}
        title={t("recipes.emptyTitle")}
        description={t("recipes.emptyDescription")}
        action={
          canManage ? (
            <Button onClick={onAdd}>
              <AppIcon name="plus" />
              {t("recipes.add")}
            </Button>
          ) : undefined
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      {canManage ? (
        <div className="flex justify-end">
          <Button onClick={onAdd}>
            <AppIcon name="plus" />
            {t("recipes.add")}
          </Button>
        </div>
      ) : null}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("recipes.columns.product")}</TableHead>
            <TableHead>{t("recipes.columns.ingredients")}</TableHead>
            {canManage ? <TableHead>{t("recipes.columns.actions")}</TableHead> : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {recipes.map((recipe) => (
            <TableRow key={recipe.productId}>
              <TableCell>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-ink">{recipe.productName}</span>
                  {!recipe.productActive ? (
                    <Badge variant="neutral">{t("recipes.inactiveProduct")}</Badge>
                  ) : null}
                </div>
              </TableCell>
              <TableCell>
                <div className="flex flex-wrap gap-1.5">
                  {recipe.lines.map((line) => (
                    <Badge key={line.itemId} variant="outline" className="font-medium">
                      {line.itemName} ·{" "}
                      <span dir="ltr">
                        {formatQuantityMilli(line.quantityMilli)} {line.itemUnit}
                      </span>
                    </Badge>
                  ))}
                </div>
              </TableCell>
              {canManage ? (
                <TableCell>
                  <Button variant="secondary" size="sm" onClick={() => onEdit(recipe)}>
                    {t("recipes.edit")}
                  </Button>
                </TableCell>
              ) : null}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
