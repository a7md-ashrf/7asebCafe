import assert from "node:assert/strict";
import test from "node:test";
import { ValidationError } from "../shared/errors";
import {
  addCalendarDays,
  buildSalesReportCsv,
  calendarDayNumber,
  createZonedCalendar,
  formatMinorAsMajor,
  listCalendarDays,
  parseCalendarDateKey,
  resolveSalesReportRange,
  type SalesReport,
} from "../shared/reports";

test("calendar date helpers validate real dates and step across month and year boundaries", () => {
  assert.deepEqual(parseCalendarDateKey("2024-02-29"), { year: 2024, month: 2, day: 29 });
  for (const invalid of [
    "2023-02-29",
    "2026-13-01",
    "2026-00-10",
    "2026-04-31",
    "26-01-01",
    "2026-1-01",
    "2026-01-01T00:00",
    "",
  ]) {
    assert.equal(parseCalendarDateKey(invalid), null, invalid);
  }
  assert.equal(addCalendarDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addCalendarDays("2024-02-28", 1), "2024-02-29");
  assert.equal(addCalendarDays("2026-01-01", -1), "2025-12-31");
  assert.equal(calendarDayNumber("2026-01-02") - calendarDayNumber("2026-01-01"), 1);
  assert.deepEqual(listCalendarDays("2026-02-27", "2026-03-02"), [
    "2026-02-27",
    "2026-02-28",
    "2026-03-01",
    "2026-03-02",
  ]);
});

test("zoned calendar resolves local dates and midnight boundaries across DST changes", () => {
  const cairo = createZonedCalendar("Africa/Cairo");
  assert.equal(cairo.localDateKey(Date.parse("2026-01-15T21:59:59.999Z")), "2026-01-15");
  assert.equal(cairo.localDateKey(Date.parse("2026-01-15T22:00:00.000Z")), "2026-01-16");
  assert.equal(
    new Date(cairo.startOfLocalDayUtc("2026-01-16")).toISOString(),
    "2026-01-15T22:00:00.000Z",
  );
  assert.equal(
    new Date(cairo.startOfLocalDayUtc("2026-04-24")).toISOString(),
    "2026-04-23T22:00:00.000Z",
  );

  const newYork = createZonedCalendar("America/New_York");
  assert.equal(
    new Date(newYork.startOfLocalDayUtc("2026-03-08")).toISOString(),
    "2026-03-08T05:00:00.000Z",
  );
  assert.equal(
    new Date(newYork.startOfLocalDayUtc("2026-03-09")).toISOString(),
    "2026-03-09T04:00:00.000Z",
  );
  assert.equal(newYork.localDateKey(Date.parse("2026-03-08T06:30:00.000Z")), "2026-03-08");
});

test("report range resolution defaults to seven days and rejects invalid or huge ranges", () => {
  const resolved = resolveSalesReportRange(
    { from: "2026-01-10", to: "2026-01-12" },
    { now: new Date("2026-01-12T15:00:00.000Z"), timezone: "Africa/Cairo" },
  );
  assert.equal(resolved.from, "2026-01-10");
  assert.equal(resolved.to, "2026-01-12");
  assert.equal(resolved.startUtc, "2026-01-09T22:00:00.000Z");
  assert.equal(resolved.endUtc, "2026-01-12T22:00:00.000Z");
  assert.deepEqual(resolved.days, ["2026-01-10", "2026-01-11", "2026-01-12"]);

  const defaults = resolveSalesReportRange(
    {},
    { now: new Date("2026-01-12T23:30:00.000Z"), timezone: "Africa/Cairo" },
  );
  assert.equal(defaults.to, "2026-01-13");
  assert.equal(defaults.from, "2026-01-07");
  assert.equal(defaults.days.length, 7);

  assert.equal(
    resolveSalesReportRange(
      { from: "2026-01-01", to: "2027-01-01" },
      { now: new Date(), timezone: "UTC" },
    ).days.length,
    366,
  );

  const expectIssues = (query: Record<string, string>, field: string) => {
    assert.throws(
      () => resolveSalesReportRange(query, { now: new Date(), timezone: "Africa/Cairo" }),
      (error: unknown) => {
        assert.ok(error instanceof ValidationError);
        assert.ok(
          error.issues.some((issue) => issue.field === field),
          `${field}: ${JSON.stringify(error.issues)}`,
        );
        return true;
      },
    );
  };
  expectIssues({ from: "2026-02-30", to: "2026-03-01" }, "from");
  expectIssues({ from: "2026-03-01", to: "bad" }, "to");
  expectIssues({ from: "2026-03-02", to: "2026-03-01" }, "from");
  expectIssues({ from: "2026-01-01", to: "2027-01-02" }, "to");
});

test("CSV export formats sections with major-unit amounts and escapes product names", () => {
  assert.equal(formatMinorAsMajor(0), "0.00");
  assert.equal(formatMinorAsMajor(5), "0.05");
  assert.equal(formatMinorAsMajor(13970), "139.70");
  assert.equal(formatMinorAsMajor(-500), "-5.00");

  const report: SalesReport = {
    from: "2026-01-10",
    to: "2026-01-10",
    timezone: "Africa/Cairo",
    currency: "EGP",
    generatedAt: "2026-01-10T12:00:00.000Z",
    summary: {
      completedOrdersCount: 1,
      itemsSold: 1,
      subtotalMinor: 1000,
      discountsMinor: 0,
      chargesMinor: 0,
      taxMinor: 0,
      salesMinor: 1000,
      refundsCount: 0,
      refundsMinor: 0,
      netSalesMinor: 1000,
      averageOrderMinor: 1000,
    },
    byOrderType: [
      { orderType: "dine_in", ordersCount: 1, itemsSold: 1, salesMinor: 1000 },
      { orderType: "takeaway", ordersCount: 0, itemsSold: 0, salesMinor: 0 },
      { orderType: "delivery", ordersCount: 0, itemsSold: 0, salesMinor: 0 },
    ],
    byPaymentMethod: [
      {
        methodName: "Cash",
        methodKind: "cash",
        paymentsCount: 1,
        paymentsMinor: 1000,
        refundsCount: 0,
        refundsMinor: 0,
        netMinor: 1000,
      },
    ],
    byDay: [
      {
        date: "2026-01-10",
        ordersCount: 1,
        salesMinor: 1000,
        refundsMinor: 0,
        netSalesMinor: 1000,
      },
    ],
    topProducts: [
      {
        productName: 'Latte, "Large"',
        variantName: "Oat",
        quantity: 2,
        revenueMinor: 2500,
      },
    ],
  };
  const csv = buildSalesReportCsv(report);
  assert.ok(csv.includes('"Latte, ""Large""",Oat,2,25.00'));
  assert.ok(csv.includes("Sales,10.00"));
  assert.ok(csv.includes("Net sales,10.00"));
  assert.ok(csv.includes("2026-01-10,1,10.00,0.00,10.00"));
  assert.ok(csv.includes("Cash,cash,1,10.00,0,0.00,10.00"));
});
