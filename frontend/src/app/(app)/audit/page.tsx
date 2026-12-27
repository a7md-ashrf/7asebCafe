"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "use-intl";
import { Alert } from "@/components/ui/alert";
import { AppIcon } from "@/components/ui/app-icon";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ApiError } from "@/lib/api-client";
import { auditApi, type AuditEvent } from "@/lib/audit-api";
import { useAuth } from "@/lib/auth-store";
import { usePreferences } from "@/lib/preferences";

type LoadState = "loading" | "ready" | "forbidden" | "error";

function formatTimestamp(value: string, locale: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG-u-nu-latn" : "en-US", {
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(date);
}

export default function AuditPage() {
  const t = useTranslations("auditPage");
  const authT = useTranslations("auth");
  const auth = useAuth();
  const { locale } = usePreferences();
  const canView = auth.permissions.includes("audit.view");

  const [loadState, setLoadState] = useState<LoadState>(canView ? "loading" : "forbidden");
  const [events, setEvents] = useState<AuditEvent[]>([]);

  useEffect(() => {
    if (loadState !== "loading") return;

    let active = true;
    auditApi
      .list({ limit: 100 })
      .then((loadedEvents) => {
        if (!active) return;
        setEvents(loadedEvents);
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
      <Card>
        <CardContent className="p-6 text-sm text-muted">{t("loading")}</CardContent>
      </Card>
    );
  }

  if (loadState === "error") {
    return <Alert variant="error">{t("loadError")}</Alert>;
  }

  if (events.length === 0) {
    return (
      <EmptyState
        icon={<AppIcon name="activity" className="h-5 w-5" />}
        title={t("title")}
        description={t("empty")}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-black tracking-tight text-ink">{t("title")}</h2>
        <p className="mt-1.5 text-sm leading-6 text-muted">{t("description")}</p>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("columns.time")}</TableHead>
            <TableHead>{t("columns.actor")}</TableHead>
            <TableHead>{t("columns.action")}</TableHead>
            <TableHead>{t("columns.entity")}</TableHead>
            <TableHead>{t("columns.metadata")}</TableHead>
            <TableHead>{t("columns.operationId")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {events.map((event) => (
            <TableRow key={event.id}>
              <TableCell className="whitespace-nowrap text-xs text-muted">
                {formatTimestamp(event.createdAt, locale)}
              </TableCell>
              <TableCell>
                {event.actor ? (
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-ink" dir="ltr">
                      {event.actor.username}
                    </p>
                    <Badge variant="brand">{authT(`roles.${event.actor.role}`)}</Badge>
                  </div>
                ) : (
                  <span className="text-xs text-muted">{t("systemActor")}</span>
                )}
              </TableCell>
              <TableCell>
                <code className="rounded-md bg-surface-2 px-1.5 py-0.5 text-xs text-ink" dir="ltr">
                  {event.action}
                </code>
              </TableCell>
              <TableCell className="text-xs text-muted" dir="ltr">
                {event.entityType ? `${event.entityType}:${event.entityId ?? "—"}` : "—"}
              </TableCell>
              <TableCell className="max-w-xs">
                <code className="block truncate text-xs text-muted" dir="ltr">
                  {Object.keys(event.metadata).length > 0 ? JSON.stringify(event.metadata) : "—"}
                </code>
              </TableCell>
              <TableCell className="max-w-40">
                <code className="block truncate text-xs text-muted" dir="ltr">
                  {event.operationId ?? "—"}
                </code>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
