import type { ArticleTravel } from "@/lib/travel/spots";
import type { GuideAssignment } from "@/lib/guides/model";
import type { ArticleAnalyticsPeriod } from "@/lib/articles/analytics-period";
export type ArticleStatus = "draft" | "scheduled" | "published";
export type ArticleDestination = "articles" | "guide";

export type ArticleTag = {
  id: string;
  name: string;
  slug: string;
  color: string;
  articleCount?: number;
};

export type ArticleSeries = {
  id: string;
  title: string;
  slug: string;
  description: string;
  articleCount?: number;
  createdAt: string;
  updatedAt: string;
};

export type ArticleSeriesAssignment = {
  seriesId: string | null;
  seriesOrder: number | null;
};

export type ArticleMedia = {
  id: string;
  storagePath: string;
  publicUrl: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  altText: string;
  creditText: string;
  createdAt: string;
  updatedAt: string;
};

export type ArticleAnalyticsPoint = {
  date: string;
  pageViews: number;
  uniqueVisitors: number;
  views: number;
  homeVisits: number;
  crowdForecastVisits: number;
  planCreations: number;
  planImageSaves: number;
  planShares: number;
};

export type ArticleAnalyticsTotals = Omit<ArticleAnalyticsPoint, "date">;

export type SiteAnalyticsEvent =
  | "page_view"
  | "advertising_page_view"
  | "home_page_view"
  | "crowd_forecast_page_view"
  | "home_view"
  | "crowd_forecast_view"
  | "plan_created"
  | "plan_image_saved"
  | "plan_shared";

export type ArticleAnalyticsItem = {
  id: string;
  title: string;
  slug: string;
  coverImageUrl: string;
  views: number;
  cumulativeViews: number;
};

export type ArticleAnalyticsData = ArticleAnalyticsPeriod & {
  cumulative: ArticleAnalyticsTotals;
  standardStartedAt: string | null;
  periodUniqueVisitors: number | null;
  legacy: {
    period: Pick<ArticleAnalyticsTotals, "uniqueVisitors" | "views" | "homeVisits" | "crowdForecastVisits">;
    cumulative: Pick<ArticleAnalyticsTotals, "uniqueVisitors" | "views" | "homeVisits" | "crowdForecastVisits">;
  };
  totalPageViews: number;
  todayPageViews: number;
  averagePageViews: number;
  pageViewsStartedAt: string | null;
  advertisingPageViews: number;
  totalDailyUniqueVisitors: number;
  todayUniqueVisitors: number;
  averageDailyUniqueVisitors: number;
  peakDailyUniqueVisitors: number;
  totalViews: number;
  todayViews: number;
  averageViews: number;
  homeVisits: number;
  todayHomeVisits: number;
  crowdForecastVisits: number;
  todayCrowdForecastVisits: number;
  planCreations: number;
  todayPlanCreations: number;
  planImageSaves: number;
  todayPlanImageSaves: number;
  planShares: number;
  todayPlanShares: number;
  daily: ArticleAnalyticsPoint[];
  topArticles: ArticleAnalyticsItem[];
};

export type ArticleSummary = {
  guide?: GuideAssignment | null;
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  seoTitle: string;
  seoDescription: string;
  coverImageUrl: string;
  status: ArticleStatus;
  destination: ArticleDestination;
  publishedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  tags: ArticleTag[];
};

export type ArticleRecord = ArticleSummary & {
  travel?: ArticleTravel;
  contentJson: Record<string, unknown>;
  contentHtml: string;
};

export type ArticleRevision = {
  id: string;
  articleId: string;
  revisionNumber: number;
  title: string;
  status: ArticleStatus;
  createdAt: string;
};

export type ArticleInput = {
  guide?: GuideAssignment | null;
  travel?: ArticleTravel;
  title: string;
  slug: string;
  excerpt: string;
  seoTitle: string;
  seoDescription: string;
  contentJson: Record<string, unknown>;
  contentHtml: string;
  coverImageUrl: string;
  status: ArticleStatus;
  destination: ArticleDestination;
  publishedAt: string | null;
  tagIds: string[];
  seriesId: string | null;
  seriesOrder: number | null;
};
