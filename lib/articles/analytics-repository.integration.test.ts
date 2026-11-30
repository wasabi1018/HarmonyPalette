import assert from "node:assert/strict";
import { before, beforeEach, mock, test } from "node:test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { analyticsDates, getAnalyticsPeriod } from "./analytics-period";

type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
const pages: { table: string; offset: number; order: string[] }[] = [];
let configured = true;
let failedTable = "";
let standardStartedAt: string | null = "2026-07-01";
const client = {
  async rpc(name: string, args: { from_date: string; to_date: string }) {
    assert.equal(name, "get_site_unique_visitors");
    if (failedTable === "visitors") return { data: null, error: { message: "visitor read failed" } };
    const records = tables.site_visitor_days ?? tables.site_daily_events.filter((row) => row.event_name === "unique_visitor")
      .flatMap((row) => Array.from({ length: Number(row.event_count) }, (_, index) => ({ visit_date: row.event_date, visitor_hash: `visitor-${index}` })));
    const history = records.filter((row) => String(row.visit_date) <= "2026-10-14");
    const range = history.filter((row) => String(row.visit_date) >= args.from_date && String(row.visit_date) <= args.to_date);
    const daily = new Map<string, Set<string>>();
    for (const row of range) {
      const date = String(row.visit_date);
      if (!daily.has(date)) daily.set(date, new Set());
      daily.get(date)!.add(String(row.visitor_hash));
    }
    return { data: { started_at: standardStartedAt, period_unique_visitors: new Set(range.map((row) => row.visitor_hash)).size,
      cumulative_unique_visitors: new Set(history.map((row) => row.visitor_hash)).size,
      daily: [...daily].map(([date, ids]) => ({ date, count: ids.size })) }, error: null };
  },
  from(table: string) {
    let upperDate = "";
    let dateColumn = "";
    const order: string[] = [];
    return {
      select() { return this; },
      async is(column: string, value: null) {
        assert.equal(column, "deleted_at");
        assert.equal(value, null);
        return { data: tables[table].filter((row) => row.deleted_at == null), error: null };
      },
      lte(column: string, value: string) {
        dateColumn = column;
        upperDate = value;
        return this;
      },
      order(column: string, options: { ascending: boolean }) {
        assert.equal(options.ascending, true);
        order.push(column);
        return this;
      },
      async range(offset: number, end: number) {
        assert.equal(upperDate, "2026-10-14");
        assert.equal(end, offset + 999);
        pages.push({ table, offset, order });
        if (failedTable === table) return { data: null, error: { message: "read failed" } };
        const rows = tables[table]
          .filter((row) => String(row[dateColumn]) <= upperDate)
          .sort((left, right) => {
            for (const column of order) {
              const result = String(left[column]).localeCompare(String(right[column]));
              if (result) return result;
            }
            return 0;
          });
        return { data: rows.slice(offset, end + 1), error: null };
      },
    };
  },
};

mock.module("server-only", { defaultExport: {} });
mock.module(pathToFileURL(resolve(__dirname, "../supabase/server.ts")), {
  namedExports: { getSupabaseAdminClient: () => configured ? client : null },
});
let repository: typeof import("./analytics-repository");
before(async () => {
  repository = await import(pathToFileURL(resolve(__dirname, "analytics-repository.ts")).href);
});
beforeEach((context) => {
  // UTC is still October 13; the dashboard must include October 14 in Japan.
  if ("mock" in context) context.mock.timers.enable({ apis: ["Date"], now: new Date("2026-10-13T15:30:00Z") });
  configured = true;
  failedTable = "";
  standardStartedAt = "2026-07-01";
  delete tables.site_visitor_days;
  pages.length = 0;
  tables.articles = [
    { id: "a", title: "記事A", slug: "a", cover_image_url: "", deleted_at: null },
    { id: "b", title: "記事B", slug: "b", cover_image_url: "", deleted_at: null },
    { id: "deleted", title: "削除済み", slug: "deleted", deleted_at: "2026-10-10" },
  ];
  tables.article_daily_views = [
    { article_id: "a", view_date: "2026-07-01", page_view_count: 100 },
    { article_id: "a", view_date: "2026-10-07", page_view_count: 20 },
    { article_id: "a", view_date: "2026-10-08", page_view_count: 3 },
    { article_id: "a", view_date: "2026-10-14", page_view_count: 4 },
    { article_id: "b", view_date: "2026-10-14", page_view_count: 10 },
    { article_id: "deleted", view_date: "2026-10-14", page_view_count: 2 },
    { article_id: "a", view_date: "2026-10-15", page_view_count: 999 },
  ];
  tables.site_daily_events = ["unique_visitor", "home_page_view", "crowd_forecast_page_view", "plan_created", "plan_image_saved", "plan_shared"]
    .flatMap((event_name) => [
      { event_name, event_date: "2026-07-01", event_count: 100 },
      { event_name, event_date: "2026-10-07", event_count: 20 },
      { event_name, event_date: "2026-10-08", event_count: 3 },
      { event_name, event_date: "2026-10-14", event_count: 4 },
      { event_name, event_date: "2026-10-15", event_count: 999 },
    ]);
});

test("all seven cumulative totals stay unchanged across periods while daily totals and rankings use the selected period", async () => {
  for (const days of [7, 30, 90]) {
    const data = await repository.getArticleAnalytics(days);
    const eventTotal = days === 7 ? 7 : 27;
    assert.deepEqual(data.cumulative, {
      pageViews: 0,
      uniqueVisitors: 100, views: 139, homeVisits: 127, crowdForecastVisits: 127,
      planCreations: 127, planImageSaves: 127, planShares: 127,
    });
    assert.equal(data.daily.length, days);
    assert.equal(data.daily.at(-1)?.date, "2026-10-14");
    assert.equal(data.totalDailyUniqueVisitors, eventTotal);
    assert.equal(data.homeVisits, eventTotal);
    assert.equal(data.crowdForecastVisits, eventTotal);
    assert.equal(data.planCreations, eventTotal);
    assert.equal(data.planImageSaves, eventTotal);
    assert.equal(data.planShares, eventTotal);
    assert.equal(data.totalViews, eventTotal + 12);
    assert.equal(data.todayUniqueVisitors, 4);
    assert.equal(data.todayViews, 16);
    assert.equal(data.todayHomeVisits, 4);
    assert.equal(data.todayCrowdForecastVisits, 4);
    assert.equal(data.todayPlanCreations, 4);
    assert.equal(data.todayPlanImageSaves, 4);
    assert.equal(data.todayPlanShares, 4);
    assert.equal(data.daily.reduce((sum, point) => sum + point.views, 0), data.totalViews);
    assert.equal(data.daily.reduce((sum, point) => sum + point.uniqueVisitors, 0), eventTotal);
    assert.equal(data.daily.reduce((sum, point) => sum + point.crowdForecastVisits, 0), eventTotal);
    assert.equal(data.averageDailyUniqueVisitors, Math.round(eventTotal / days * 10) / 10);
    assert.equal(data.topArticles[0].id, days === 7 ? "b" : "a");
    assert.equal(data.topArticles.find((article) => article.id === "a")?.cumulativeViews, 127);
    assert.ok(data.topArticles.every((article) => article.id !== "deleted"));
  }
});

test("cumulative totals include history beyond 90 days and every page beyond the 1000-row API limit", async () => {
  tables.article_daily_views = Array.from({ length: 1005 }, (_, index) => ({
    article_id: `historical-${index}`, view_date: "2026-07-01", page_view_count: 2,
  }));
  tables.site_daily_events = Array.from({ length: 1005 }, (_, index) => ({
    event_name: "home_page_view", event_date: new Date(Date.UTC(2020, 0, index + 1)).toISOString().slice(0, 10), event_count: 3,
  }));
  const data = await repository.getArticleAnalytics(7);
  assert.equal(data.cumulative.views, 2010);
  assert.equal(data.cumulative.homeVisits, 3015);
  assert.equal(data.totalViews, 0);
  assert.equal(data.homeVisits, 0);
  assert.deepEqual(pages.filter((page) => page.table === "article_daily_views").map((page) => page.offset), [0, 1000]);
  assert.deepEqual(pages.filter((page) => page.table === "site_daily_events").map((page) => page.offset), [0, 1000]);
  assert.deepEqual(pages[0].order, ["view_date", "article_id"]);
  assert.deepEqual(pages[1].order, ["event_date", "event_name"]);
});

test("empty data returns zero cumulative totals and invalid periods fall back to 30 days", async () => {
  tables.article_daily_views = [];
  tables.site_daily_events = [];
  const data = await repository.getArticleAnalytics(365);
  assert.equal(data.rangeDays, 30);
  assert.deepEqual(Object.values(data.cumulative), [0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(data.daily.length, 30);
  assert.deepEqual(data.topArticles, []);
});

test("crowd forecast visits stay separate from TOP visits and return zero before tracking starts", async () => {
  tables.site_daily_events = tables.site_daily_events.filter((row) => row.event_name !== "crowd_forecast_page_view");
  const beforeTracking = await repository.getArticleAnalytics(7);
  assert.equal(beforeTracking.crowdForecastVisits, 0);
  assert.equal(beforeTracking.todayCrowdForecastVisits, 0);
  assert.equal(beforeTracking.cumulative.crowdForecastVisits, 0);
  assert.ok(beforeTracking.daily.every((point) => point.crowdForecastVisits === 0));
  tables.site_daily_events.push(
    { event_name: "crowd_forecast_page_view", event_date: "2026-07-01", event_count: 50 },
    { event_name: "crowd_forecast_page_view", event_date: "2026-10-08", event_count: 8 },
    { event_name: "crowd_forecast_page_view", event_date: "2026-10-14", event_count: 9 },
  );
  const data = await repository.getArticleAnalytics(7);
  assert.equal(data.crowdForecastVisits, 17);
  assert.equal(data.todayCrowdForecastVisits, 9);
  assert.equal(data.cumulative.crowdForecastVisits, 67);
  assert.equal(data.homeVisits, beforeTracking.homeVisits);
  assert.equal(data.cumulative.homeVisits, beforeTracking.cumulative.homeVisits);
  assert.equal(data.totalDailyUniqueVisitors, beforeTracking.totalDailyUniqueVisitors);
});

test("failed cumulative reads surface an error rather than silently displaying incomplete totals", async () => {
  failedTable = "site_daily_events";
  await assert.rejects(() => repository.getArticleAnalytics(7), /read failed/);
  configured = false;
  await assert.rejects(() => repository.getArticleAnalytics(7), /秘密鍵/);
});

test("a past month includes its boundaries and excludes other months from all metrics and rankings", async () => {
  tables.article_daily_views.push(
    { article_id: "a", view_date: "2026-08-31", page_view_count: 90 },
    { article_id: "a", view_date: "2026-09-01", page_view_count: 2 },
    { article_id: "b", view_date: "2026-09-30", page_view_count: 5 },
    { article_id: "a", view_date: "2026-10-01", page_view_count: 80 },
  );
  for (const event_name of ["unique_visitor", "home_page_view", "crowd_forecast_page_view", "plan_created", "plan_image_saved", "plan_shared"]) {
    tables.site_daily_events.push(
      { event_name, event_date: "2026-08-31", event_count: 90 },
      { event_name, event_date: "2026-09-01", event_count: 2 },
      { event_name, event_date: "2026-09-30", event_count: 5 },
      { event_name, event_date: "2026-10-01", event_count: 80 },
    );
  }
  const month = await repository.getArticleAnalytics("2026-09");
  const rolling = await repository.getArticleAnalytics(30);
  assert.equal(month.month, "2026-09");
  assert.equal(month.rangeDays, 30);
  assert.equal(month.startDate, "2026-09-01");
  assert.equal(month.endDate, "2026-09-30");
  assert.equal(month.daily.length, 30);
  assert.equal(month.daily[0].date, "2026-09-01");
  assert.equal(month.daily.at(-1)?.date, "2026-09-30");
  for (const metric of ["uniqueVisitors", "views", "homeVisits", "crowdForecastVisits", "planCreations", "planImageSaves", "planShares"] as const) {
    assert.equal(month.daily[0][metric], 2);
    assert.equal(month.daily.at(-1)?.[metric], 5);
    assert.equal(month.daily.reduce((sum, point) => sum + point[metric], 0), 7);
  }
  for (const total of [month.totalDailyUniqueVisitors, month.totalViews, month.homeVisits, month.crowdForecastVisits, month.planCreations, month.planImageSaves, month.planShares]) assert.equal(total, 7);
  assert.equal(month.averageDailyUniqueVisitors, 0.2);
  assert.equal(month.averageViews, 0.2);
  assert.deepEqual(month.topArticles.map(({ id, views }) => ({ id, views })), [{ id: "b", views: 5 }, { id: "a", views: 2 }]);
  assert.deepEqual(month.cumulative, rolling.cumulative);
});

test("the current month stops at today in Japan and uses elapsed days for averages", async () => {
  const data = await repository.getArticleAnalytics("2026-10");
  assert.equal(data.month, "2026-10");
  assert.equal(data.today, "2026-10-14");
  assert.equal(data.startDate, "2026-10-01");
  assert.equal(data.endDate, "2026-10-14");
  assert.equal(data.rangeDays, 14);
  assert.equal(data.daily.length, 14);
  assert.equal(data.totalDailyUniqueVisitors, 27);
  assert.equal(data.totalViews, 39);
  assert.equal(data.averageDailyUniqueVisitors, 1.9);
  assert.equal(data.averageViews, 2.8);
  assert.equal(data.todayViews, 16);
});

test("calendar months handle leap years, year boundaries, and months without measurements", async () => {
  for (const [month, days] of [["2024-02", 29], ["2025-02", 28], ["2025-12", 31], ["2026-01", 31], ["2026-04", 30]] as const) {
    const data = await repository.getArticleAnalytics(month);
    assert.equal(data.rangeDays, days);
    assert.equal(data.daily[0].date, `${month}-01`);
    assert.equal(data.daily.at(-1)?.date, `${month}-${days}`);
    assert.equal(data.totalViews, 0);
    assert.equal(data.totalDailyUniqueVisitors, 0);
    assert.deepEqual(data.topArticles, []);
  }
  const firstOfMonth = getAnalyticsPeriod("2026-11", new Date("2026-10-31T15:00:00Z"));
  assert.equal(firstOfMonth.rangeDays, 1);
  assert.deepEqual(analyticsDates(firstOfMonth), ["2026-11-01"]);
});

test("invalid and future months fall back to 30 days", async () => {
  for (const month of ["2026-13", "2026-00", "2026-1", "2026-10-01", "0000-01", "2026-11", "invalid", ""]) {
    const data = await repository.getArticleAnalytics(month);
    assert.equal(data.month, null);
    assert.equal(data.rangeDays, 30);
    assert.equal(data.startDate, "2026-09-15");
    assert.equal(data.endDate, "2026-10-14");
  }
});

test("PV counts only page_view events, uses month boundaries, and keeps independent cumulative totals", async () => {
  tables.site_daily_events.push(
    { event_name: "page_view", event_date: "2026-09-15", event_count: 50 },
    { event_name: "page_view", event_date: "2026-09-30", event_count: 60 },
    { event_name: "page_view", event_date: "2026-10-01", event_count: 4 },
    { event_name: "page_view", event_date: "2026-10-14", event_count: 10 },
    { event_name: "page_view", event_date: "2026-10-15", event_count: 999 },
  );
  const past = await repository.getArticleAnalytics("2026-09");
  assert.equal(past.totalPageViews, 110);
  assert.equal(past.cumulative.pageViews, 124);
  assert.equal(past.pageViewsStartedAt, "2026-09-15");
  assert.equal(past.averagePageViews, 6.9); // 16 days with measurement coverage, including zeros.
  assert.equal(past.daily.reduce((sum, point) => sum + point.pageViews, 0), 110);
  assert.equal(past.totalViews, 0); // Article counts and visits cannot be used as total PV.
  const current = await repository.getArticleAnalytics("2026-10");
  assert.equal(current.totalPageViews, 14);
  assert.equal(current.todayPageViews, 10);
  assert.equal(current.averagePageViews, 1);
  assert.equal(current.cumulative.pageViews, past.cumulative.pageViews);
  const rolling = await repository.getArticleAnalytics(7);
  assert.equal(rolling.totalPageViews, 10);
  assert.equal(rolling.cumulative.pageViews, 124);
});

test("PV before tracking is distinguishable from a measured period with zero views", async () => {
  const untracked = await repository.getArticleAnalytics("2026-09");
  assert.equal(untracked.pageViewsStartedAt, null);
  assert.equal(untracked.totalPageViews, 0);
  tables.site_daily_events.push({ event_name: "page_view", event_date: "2026-09-01", event_count: 5 });
  const beforeStart = await repository.getArticleAnalytics("2026-08");
  assert.equal(beforeStart.pageViewsStartedAt, "2026-09-01");
  assert.equal(beforeStart.totalPageViews, 0);
  const measuredZero = await repository.getArticleAnalytics("2026-10");
  assert.equal(measuredZero.pageViewsStartedAt, "2026-09-01");
  assert.equal(measuredZero.totalPageViews, 0);
  assert.equal(measuredZero.averagePageViews, 0);
});

test("period UU deduplicates the same browser across days while daily UU remains daily", async () => {
  tables.site_visitor_days = [
    { visit_date: "2026-10-08", visitor_hash: "a" },
    { visit_date: "2026-10-14", visitor_hash: "a" },
    { visit_date: "2026-10-14", visitor_hash: "b" },
  ];
  const data = await repository.getArticleAnalytics("2026-10");
  assert.equal(data.periodUniqueVisitors, 2);
  assert.equal(data.totalDailyUniqueVisitors, 3);
  assert.equal(data.todayUniqueVisitors, 2);
  assert.equal(data.cumulative.uniqueVisitors, 2);
});

test("legacy values stay available as reference without inflating standard counts", async () => {
  tables.site_visitor_days = [];
  tables.article_daily_views = [{ article_id: "a", view_date: "2026-10-14", view_count: 90, page_view_count: 3 }];
  tables.site_daily_events = [
    { event_name: "unique_visitor", event_date: "2026-10-14", event_count: 50 },
    { event_name: "home_view", event_date: "2026-10-14", event_count: 80 },
    { event_name: "home_page_view", event_date: "2026-10-14", event_count: 7 },
    { event_name: "crowd_forecast_view", event_date: "2026-10-14", event_count: 60 },
    { event_name: "crowd_forecast_page_view", event_date: "2026-10-14", event_count: 4 },
  ];
  const data = await repository.getArticleAnalytics(7);
  assert.equal(data.periodUniqueVisitors, 0);
  assert.equal(data.totalViews, 3);
  assert.equal(data.homeVisits, 7);
  assert.equal(data.crowdForecastVisits, 4);
  assert.deepEqual(data.legacy.period, { uniqueVisitors: 50, views: 90, homeVisits: 80, crowdForecastVisits: 60 });
  standardStartedAt = "2026-10-14";
  assert.equal((await repository.getArticleAnalytics("2026-09")).periodUniqueVisitors, null);
  failedTable = "visitors";
  await assert.rejects(() => repository.getArticleAnalytics(7), /visitor read failed/);
});
