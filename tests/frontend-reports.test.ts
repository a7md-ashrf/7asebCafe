import assert from "node:assert/strict";
import test from "node:test";
import type { ApiClient, ApiRequestOptions } from "../frontend/src/lib/api-client";
import {
  addDaysToDateKey,
  calendarDayCount,
  formatReportDate,
  isValidDateKey,
  localDateKey,
  resolvePresetRange,
} from "../frontend/src/lib/report-dates";
import { createReportsApi } from "../frontend/src/lib/reports-api";

function recordingClient() {
  const calls: Array<{ path: string; options: ApiRequestOptions | undefined }> = [];
  const client: ApiClient = {
    async request<T>(path: string, options?: ApiRequestOptions): Promise<T> {
      calls.push({ path, options });
      if (path.includes("/export")) return { fileName: "sales.csv", csv: "a,b\r\n" } as T;
      return { report: { from: "2026-01-10", to: "2026-01-12" } } as T;
    },
  };
  return { calls, client };
}

test("reports API client requests sales reports and exports with date filters", async () => {
  const { calls, client } = recordingClient();
  const api = createReportsApi(client);

  const report = await api.getSales();
  assert.equal(report.from, "2026-01-10");
  assert.deepEqual(calls.at(-1), { path: "/api/reports/sales", options: undefined });

  await api.getSales({ from: "2026-01-10", to: "2026-01-12" });
  assert.deepEqual(calls.at(-1), {
    path: "/api/reports/sales?from=2026-01-10&to=2026-01-12",
    options: undefined,
  });

  const file = await api.exportSales({ from: "2026-01-10", to: "2026-01-12" });
  assert.equal(file.fileName, "sales.csv");
  assert.deepEqual(calls.at(-1), {
    path: "/api/reports/sales/export?from=2026-01-10&to=2026-01-12",
    options: undefined,
  });

  await api.exportSales();
  assert.deepEqual(calls.at(-1), {
    path: "/api/reports/sales/export",
    options: undefined,
  });
});

test("report date helpers compute presets, steps, validation, and localized labels", () => {
  assert.equal(isValidDateKey("2024-02-29"), true);
  assert.equal(isValidDateKey("2026-02-29"), false);
  assert.equal(isValidDateKey("2026-1-01"), false);
  assert.equal(addDaysToDateKey("2026-12-31", 1), "2027-01-01");
  assert.equal(addDaysToDateKey("2026-03-02", -2), "2026-02-28");
  assert.equal(calendarDayCount("2026-01-01", "2026-01-07"), 7);

  assert.deepEqual(resolvePresetRange("today", "2026-03-15"), {
    from: "2026-03-15",
    to: "2026-03-15",
  });
  assert.deepEqual(resolvePresetRange("last7", "2026-03-15"), {
    from: "2026-03-09",
    to: "2026-03-15",
  });
  assert.deepEqual(resolvePresetRange("last30", "2026-03-30"), {
    from: "2026-03-01",
    to: "2026-03-30",
  });
  assert.deepEqual(resolvePresetRange("thisMonth", "2026-03-15"), {
    from: "2026-03-01",
    to: "2026-03-15",
  });

  assert.equal(localDateKey(new Date("2026-01-15T22:30:00.000Z"), "Africa/Cairo"), "2026-01-16");
  assert.equal(
    localDateKey(new Date("2026-01-15T22:30:00.000Z"), "America/New_York"),
    "2026-01-15",
  );
  assert.equal(formatReportDate("2026-01-10", "en"), "Jan 10, 2026");
});
