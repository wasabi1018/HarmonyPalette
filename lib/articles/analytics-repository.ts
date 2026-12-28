import "server-only";

import type {
  ArticleAnalyticsData,
  ArticleAnalyticsItem,
  ArticleAnalyticsTotals,
  SiteAnalyticsEvent,
} from "@/lib/articles/types";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { analyticsDates, getAnalyticsPeriod } from "@/lib/articles/analytics-period";

type Row = Record<string, unknown>;

function asText(value: unknown) {
  return typeof value === "string" ? value : "";
}

export async function incrementArticleView(slug: string) {
  const client = getSupabaseAdminClient();
  if (!client) throw new Error("閲覧数の集計が設定されていません。");
  const { data, error } = await client.rpc("increment_article_view", {
    article_slug: slug,
  });
  if (error) throw new Error(error.message);
  return data === true;
}

export async function incrementSiteAnalyticsEvent(eventName: SiteAnalyticsEvent) {
  const client = getSupabaseAdminClient();
  if (!client) throw new Error("アクセス数の集計が設定されていません。");
  const { data, error } = await client.rpc("increment_site_analytics_event", {
    site_event_name: eventName,
  });
  if (error) throw new Error(error.message);
  return data === true;
}

export async function incrementArticlePageView(slug: string) {
  const client = getSupabaseAdminClient();
  if (!client) throw new Error("閲覧数の集計が設定されていません。");
  const { data, error } = await client.rpc("increment_article_page_view", { article_slug: slug });
  if (error) throw new Error(error.message);
  return data === true;
}

export async function recordDailyUniqueVisitor(visitDate: string, visitorHash: string) {
  const client = getSupabaseAdminClient();
  if (!client) throw new Error("アクセス数の集計が設定されていません。");
  const { data, error } = await client.rpc("record_daily_unique_visitor", {
    visitor_date_arg: visitDate,
    visitor_hash_arg: visitorHash,
  });
  if (error) throw new Error(error.message);
  return data === true;
}

async function listViewRows(today: string) {
  const client = getSupabaseAdminClient();
  if (!client) throw new Error("Supabaseのサーバー用秘密鍵が設定されていません。");
  const rows: Row[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await client
      .from("article_daily_views")
      .select("article_id,view_date,view_count,page_view_count")
      .lte("view_date", today)
      .order("view_date", { ascending: true })
      .order("article_id", { ascending: true })
      .range(offset, offset + 999);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as Row[]));
    if ((data?.length || 0) < 1000) break;
  }
  return rows;
}

export async function recordUniqueVisitor(visitDate: string, visitorHash: string) {
  const client = getSupabaseAdminClient();
  if (!client) throw new Error("アクセス数の集計が設定されていません。");
  const { data, error } = await client.rpc("record_site_visitor", { visit_date_arg: visitDate, visitor_hash_arg: visitorHash });
  if (error) throw new Error(error.message);
  return data === true;
}

async function listSiteEventRows(today: string) {
  const client = getSupabaseAdminClient();
  if (!client) throw new Error("Supabaseのサーバー用秘密鍵が設定されていません。");
  const rows: Row[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await client
      .from("site_daily_events")
      .select("event_name,event_date,event_count")
      .lte("event_date", today)
      .order("event_date", { ascending: true })
      .order("event_name", { ascending: true })
      .range(offset, offset + 999);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as Row[]));
    if ((data?.length || 0) < 1000) break;
  }
  return rows;
}

export async function getArticleAnalytics(selection: number | string): Promise<ArticleAnalyticsData> {
  const period = getAnalyticsPeriod(selection);
  const { startDate, endDate, today } = period;
  const client = getSupabaseAdminClient();
  if (!client) throw new Error("Supabaseのサーバー用秘密鍵が設定されていません。");
  const [{ data: articles, error: articlesError }, views, siteEvents, { data: visitorData, error: visitorsError }] = await Promise.all([
    client
      .from("articles")
      .select("id,title,slug,cover_image_url")
      .is("deleted_at", null),
    listViewRows(today),
    listSiteEventRows(today),
    client.rpc("get_site_unique_visitors", { from_date: startDate, to_date: endDate }),
  ]);
  if (articlesError) throw new Error(articlesError.message);
  if (visitorsError) throw new Error(visitorsError.message);
  const visitors = (visitorData ?? {}) as Row;
  const standardStartedAt = asText(visitors.started_at) || null;
  const legacy = {
    period: { uniqueVisitors: 0, views: 0, homeVisits: 0, crowdForecastVisits: 0 },
    cumulative: { uniqueVisitors: 0, views: 0, homeVisits: 0, crowdForecastVisits: 0 },
  };

  const articleMap = new Map<string, ArticleAnalyticsItem>(
    (articles ?? []).map((article) => {
      const row = article as Row;
      const id = asText(row.id);
      return [id, {
        id,
        title: asText(row.title),
        slug: asText(row.slug),
        coverImageUrl: asText(row.cover_image_url),
        views: 0,
        cumulativeViews: 0,
      }];
    }),
  );
  const cumulative: ArticleAnalyticsTotals = {
    pageViews: 0,
    uniqueVisitors: Number(visitors.cumulative_unique_visitors || 0),
    views: 0,
    homeVisits: 0,
    crowdForecastVisits: 0,
    planCreations: 0,
    planImageSaves: 0,
    planShares: 0,
  };
  const dateTotals = new Map<string, number>();
  const pageViewTotals = new Map<string, number>();
  let pageViewsStartedAt: string | null = null;
  let totalPageViews = 0;
  let advertisingPageViews = 0;
  const uniqueVisitorTotals = new Map<string, number>((Array.isArray(visitors.daily) ? visitors.daily : []).map((point: Row) => [asText(point.date), Number(point.count || 0)]));
  const homeVisitTotals = new Map<string, number>();
  const crowdForecastVisitTotals = new Map<string, number>();
  const planCreationTotals = new Map<string, number>();
  const planImageSaveTotals = new Map<string, number>();
  const planShareTotals = new Map<string, number>();
  let totalViews = 0;
  let todayViews = 0;
  let homeVisits = 0;
  let todayHomeVisits = 0;
  let crowdForecastVisits = 0;
  let todayCrowdForecastVisits = 0;
  let planCreations = 0;
  let todayPlanCreations = 0;
  let planImageSaves = 0;
  let todayPlanImageSaves = 0;
  let planShares = 0;
  let todayPlanShares = 0;

  views.forEach((row) => {
    const count = Number(row.page_view_count || 0);
    const oldCount = Number(row.view_count || 0);
    const date = asText(row.view_date);
    const article = articleMap.get(asText(row.article_id));
    cumulative.views += count;
    if (article) article.cumulativeViews += count;
    legacy.cumulative.views += oldCount;
    if (date < startDate || date > endDate) return;
    legacy.period.views += oldCount;
    if (article) article.views += count;
    dateTotals.set(date, (dateTotals.get(date) || 0) + count);
    totalViews += count;
    if (date === today) todayViews += count;
  });

  siteEvents.forEach((row) => {
    const count = Number(row.event_count || 0);
    const date = asText(row.event_date);
    const eventName = asText(row.event_name);
    if (eventName === "page_view") {
      cumulative.pageViews += count;
      if (!pageViewsStartedAt || date < pageViewsStartedAt) pageViewsStartedAt = date;
    }
    const legacyKey = eventName === "unique_visitor" ? "uniqueVisitors" : eventName === "home_view" ? "homeVisits" : eventName === "crowd_forecast_view" ? "crowdForecastVisits" : null;
    if (legacyKey) legacy.cumulative[legacyKey] += count;
    if (eventName === "home_page_view") cumulative.homeVisits += count;
    if (eventName === "crowd_forecast_page_view") cumulative.crowdForecastVisits += count;
    if (eventName === "plan_created") cumulative.planCreations += count;
    if (eventName === "plan_image_saved") cumulative.planImageSaves += count;
    if (eventName === "plan_shared") cumulative.planShares += count;
    if (date < startDate || date > endDate) return;
    if (legacyKey) legacy.period[legacyKey] += count;
    if (eventName === "page_view") {
      pageViewTotals.set(date, (pageViewTotals.get(date) || 0) + count);
      totalPageViews += count;
    }
    if (eventName === "advertising_page_view") advertisingPageViews += count;
    if (eventName === "home_page_view") {
      homeVisitTotals.set(date, (homeVisitTotals.get(date) || 0) + count);
      homeVisits += count;
      if (date === today) todayHomeVisits += count;
    }
    if (eventName === "crowd_forecast_page_view") {
      crowdForecastVisitTotals.set(date, (crowdForecastVisitTotals.get(date) || 0) + count);
      crowdForecastVisits += count;
      if (date === today) todayCrowdForecastVisits += count;
    }
    if (eventName === "plan_created") {
      planCreationTotals.set(date, (planCreationTotals.get(date) || 0) + count);
      planCreations += count;
      if (date === today) todayPlanCreations += count;
    }
    if (eventName === "plan_image_saved") {
      planImageSaveTotals.set(date, (planImageSaveTotals.get(date) || 0) + count);
      planImageSaves += count;
      if (date === today) todayPlanImageSaves += count;
    }
    if (eventName === "plan_shared") {
      planShareTotals.set(date, (planShareTotals.get(date) || 0) + count);
      planShares += count;
      if (date === today) todayPlanShares += count;
    }
  });

  const daily = analyticsDates(period).map((date) => {
    return {
      date,
      pageViews: pageViewTotals.get(date) || 0,
      uniqueVisitors: uniqueVisitorTotals.get(date) || 0,
      views: dateTotals.get(date) || 0,
      homeVisits: homeVisitTotals.get(date) || 0,
      crowdForecastVisits: crowdForecastVisitTotals.get(date) || 0,
      planCreations: planCreationTotals.get(date) || 0,
      planImageSaves: planImageSaveTotals.get(date) || 0,
      planShares: planShareTotals.get(date) || 0,
    };
  });
  const topArticles = Array.from(articleMap.values())
    .filter((article) => article.views > 0)
    .sort((left, right) => right.views - left.views)
    .slice(0, 10);
  const totalDailyUniqueVisitors = daily.reduce(
    (total, point) => total + point.uniqueVisitors,
    0,
  );
  const pageViewDays = daily.filter((point) => (
    pageViewsStartedAt !== null && point.date >= pageViewsStartedAt
  )).length;
  const standardDays = daily.filter((point) => standardStartedAt !== null && point.date >= standardStartedAt).length;

  return {
    ...period,
    cumulative,
    standardStartedAt,
    periodUniqueVisitors: standardStartedAt && endDate >= standardStartedAt ? Number(visitors.period_unique_visitors || 0) : null,
    legacy,
    totalPageViews,
    todayPageViews: pageViewTotals.get(today) || 0,
    averagePageViews: pageViewDays ? Math.round((totalPageViews / pageViewDays) * 10) / 10 : 0,
    pageViewsStartedAt,
    advertisingPageViews,
    totalDailyUniqueVisitors,
    todayUniqueVisitors: uniqueVisitorTotals.get(today) || 0,
    averageDailyUniqueVisitors: standardDays ? Math.round((totalDailyUniqueVisitors / standardDays) * 10) / 10 : 0,
    peakDailyUniqueVisitors: Math.max(...daily.map((point) => point.uniqueVisitors), 0),
    totalViews,
    todayViews,
    averageViews: standardDays ? Math.round((totalViews / standardDays) * 10) / 10 : 0,
    homeVisits,
    todayHomeVisits,
    crowdForecastVisits,
    todayCrowdForecastVisits,
    planCreations,
    todayPlanCreations,
    planImageSaves,
    todayPlanImageSaves,
    planShares,
    todayPlanShares,
    daily,
    topArticles,
  };
}
