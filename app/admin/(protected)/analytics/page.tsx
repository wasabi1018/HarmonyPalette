import type { Metadata } from "next";
import { ArticleAnalyticsDashboard } from "@/components/admin/article-analytics-dashboard";
import { getArticleAnalytics } from "@/lib/articles/analytics-repository";
import type { ArticleAnalyticsData } from "@/lib/articles/types";
import { getAnalyticsPeriod, type ArticleAnalyticsPeriod } from "@/lib/articles/analytics-period";

export const metadata: Metadata = {
  title: "サイト分析",
  description: "月間PV、期間内のユニーク訪問者、ページ表示回数、マイプランの利用回数を確認します。",
};

export const dynamic = "force-dynamic";

function emptyAnalytics(period: ArticleAnalyticsPeriod): ArticleAnalyticsData {
  return {
    ...period,
    standardStartedAt: null,
    periodUniqueVisitors: null,
    legacy: {
      period: { uniqueVisitors: 0, views: 0, homeVisits: 0, crowdForecastVisits: 0 },
      cumulative: { uniqueVisitors: 0, views: 0, homeVisits: 0, crowdForecastVisits: 0 },
    },
    cumulative: {
      pageViews: 0,
      uniqueVisitors: 0,
      views: 0,
      homeVisits: 0,
      crowdForecastVisits: 0,
      planCreations: 0,
      planImageSaves: 0,
      planShares: 0,
    },
    totalPageViews: 0,
    todayPageViews: 0,
    averagePageViews: 0,
    pageViewsStartedAt: null,
    advertisingPageViews: 0,
    totalDailyUniqueVisitors: 0,
    todayUniqueVisitors: 0,
    averageDailyUniqueVisitors: 0,
    peakDailyUniqueVisitors: 0,
    totalViews: 0,
    todayViews: 0,
    averageViews: 0,
    homeVisits: 0,
    todayHomeVisits: 0,
    crowdForecastVisits: 0,
    todayCrowdForecastVisits: 0,
    planCreations: 0,
    todayPlanCreations: 0,
    planImageSaves: 0,
    todayPlanImageSaves: 0,
    planShares: 0,
    todayPlanShares: 0,
    daily: [],
    topArticles: [],
  };
}

export default async function AdminAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string | string[]; month?: string | string[] }>;
}) {
  const { days: daysParam = "30", month } = await searchParams;
  const requestedDays = Number(daysParam);
  const rangeDays = [7, 30, 90].includes(requestedDays) ? requestedDays : 30;
  const period = getAnalyticsPeriod(typeof month === "string" ? month : rangeDays);
  try {
    return <ArticleAnalyticsDashboard data={await getArticleAnalytics(period.month ?? period.rangeDays)} />;
  } catch {
    return (
      <ArticleAnalyticsDashboard
        data={emptyAnalytics(period)}
        setupError="アクセス分析を利用するには、Supabaseで最新のマイグレーションを適用してください。"
      />
    );
  }
}
