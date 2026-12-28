"use client";

import { useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  ClipboardCheck,
  Download,
  Eye,
  Home,
  ImageDown,
  CalendarDays,
  Share2,
  UsersRound,
  PanelsTopLeft,
} from "lucide-react";
import type { ArticleAnalyticsData, ArticleAnalyticsPoint } from "@/lib/articles/types";

type MetricKey =
  | "pageViews"
  | "uniqueVisitors"
  | "views"
  | "homeVisits"
  | "crowdForecastVisits"
  | "planCreations"
  | "planImageSaves"
  | "planShares";

const METRICS: Record<MetricKey, {
  label: string;
  shortLabel: string;
  barClass: string;
  selectedClass: string;
}> = {
  pageViews: {
    label: "PV（ページ表示数）",
    shortLabel: "PV",
    barClass: "bg-[#aa91cf]/80 group-hover:bg-[#8264a6]",
    selectedClass: "bg-[#8264a6] ring-[#8264a6]/25",
  },
  uniqueVisitors: {
    label: "日次ユニーク訪問",
    shortLabel: "UU",
    barClass: "bg-[#39a6a0]/80 group-hover:bg-[#248a85]",
    selectedClass: "bg-[#248a85] ring-[#248a85]/25",
  },
  views: {
    label: "記事表示回数",
    shortLabel: "記事表示",
    barClass: "bg-pink/75 group-hover:bg-pink",
    selectedClass: "bg-pink ring-pink/25",
  },
  homeVisits: {
    label: "TOPページ表示回数",
    shortLabel: "TOP表示",
    barClass: "bg-[#75a7d8]/80 group-hover:bg-[#5687bd]",
    selectedClass: "bg-[#5687bd] ring-[#5687bd]/25",
  },
  crowdForecastVisits: {
    label: "混雑予想ページ表示回数",
    shortLabel: "混雑予想表示",
    barClass: "bg-[#62b5bf]/80 group-hover:bg-[#368995]",
    selectedClass: "bg-[#368995] ring-[#368995]/25",
  },
  planCreations: {
    label: "マイプラン作成",
    shortLabel: "プラン作成",
    barClass: "bg-[#70ae94]/80 group-hover:bg-[#4d987a]",
    selectedClass: "bg-[#4d987a] ring-[#4d987a]/25",
  },
  planImageSaves: {
    label: "マイプラン画像保存",
    shortLabel: "画像保存",
    barClass: "bg-[#d49a5d]/80 group-hover:bg-[#bd7f3f]",
    selectedClass: "bg-[#bd7f3f] ring-[#bd7f3f]/25",
  },
  planShares: {
    label: "マイプラン共有",
    shortLabel: "共有",
    barClass: "bg-[#9b7fbd]/80 group-hover:bg-[#8264a6]",
    selectedClass: "bg-[#8264a6] ring-[#8264a6]/25",
  },
};

function formatShortDate(value: string) {
  const date = new Date(`${value}T00:00:00+09:00`);
  return new Intl.DateTimeFormat("ja-JP", {
    month: "numeric",
    day: "numeric",
  }).format(date);
}

function formatLongDate(value: string) {
  const date = new Date(`${value}T00:00:00+09:00`);
  return new Intl.DateTimeFormat("ja-JP", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(date);
}

function metricValue(point: ArticleAnalyticsPoint, metric: MetricKey) {
  return point[metric];
}

function average(total: number, days: number) {
  return days ? Math.round((total / days) * 10) / 10 : 0;
}

export function ArticleAnalyticsDashboard({
  data,
  setupError = "",
}: {
  data: ArticleAnalyticsData;
  setupError?: string;
}) {
  const [metric, setMetric] = useState<MetricKey>("uniqueVisitors");
  const [selectedDate, setSelectedDate] = useState("");
  const metricConfig = METRICS[metric];
  const selectedPoint = data.daily.find((point) => point.date === selectedDate);
  const maxValue = Math.max(...data.daily.map((point) => metricValue(point, metric)), 0);
  const periodLabel = data.month
    ? `${Number(data.month.slice(0, 4))}年${Number(data.month.slice(5, 7))}月`
    : `${data.rangeDays}日間`;
  const todayDetail = (value: number) => data.endDate === data.today
    ? `今日 ${value.toLocaleString("ja-JP")}件 ・ `
    : "";
  const hasPageViews = Boolean(data.pageViewsStartedAt && data.pageViewsStartedAt <= data.endDate);
  const pageViewRecorded = (date: string) => Boolean(data.pageViewsStartedAt && date >= data.pageViewsStartedAt);
  const standardRecorded = (date: string) => Boolean(data.standardStartedAt && date >= data.standardStartedAt);
  const hasStandard = standardRecorded(data.endDate);
  const standardDays = data.daily.filter((point) => standardRecorded(point.date)).length;
  const metricRecorded = (date: string) => metric === "pageViews" ? pageViewRecorded(date)
    : ["uniqueVisitors", "views", "homeVisits", "crowdForecastVisits"].includes(metric) ? standardRecorded(date) : true;
  const pageViewCoverage = !data.pageViewsStartedAt
    ? "PVはまだ記録されていません。計測開始後に表示されます。"
    : `PVの記録開始日：${formatLongDate(data.pageViewsStartedAt)}。開始前のPVは含まれません。`;

  const downloadCsv = () => {
    const rows = [
      ["日付", "PV（ページ表示数）", "日次UU（ブラウザ数）", "記事表示回数", "TOPページ表示回数", "混雑予想ページ表示回数", "プラン作成回数", "画像保存操作回数", "共有完了回数"],
      ...data.daily.map((point) => [
        point.date,
        pageViewRecorded(point.date) ? String(point.pageViews) : "未計測",
        standardRecorded(point.date) ? String(point.uniqueVisitors) : "未計測",
        standardRecorded(point.date) ? String(point.views) : "未計測",
        standardRecorded(point.date) ? String(point.homeVisits) : "未計測",
        standardRecorded(point.date) ? String(point.crowdForecastVisits) : "未計測",
        String(point.planCreations),
        String(point.planImageSaves),
        String(point.planShares),
      ]),
      [],
      ["集計期間", "PV（ページ表示数）", "期間内UU（重複除外）", "記事表示回数", "TOPページ表示回数", "混雑予想ページ表示回数", "プラン作成回数", "画像保存操作回数", "共有完了回数"],
      [`${periodLabel}合計（${data.startDate}〜${data.endDate}）`, hasPageViews ? String(data.totalPageViews) : "未計測", data.periodUniqueVisitors === null ? "未計測" : String(data.periodUniqueVisitors), hasStandard ? String(data.totalViews) : "未計測", hasStandard ? String(data.homeVisits) : "未計測", hasStandard ? String(data.crowdForecastVisits) : "未計測", String(data.planCreations), String(data.planImageSaves), String(data.planShares)],
      ["累計（計測開始から）", data.pageViewsStartedAt ? String(data.cumulative.pageViews) : "未計測", data.standardStartedAt ? String(data.cumulative.uniqueVisitors) : "未計測", data.standardStartedAt ? String(data.cumulative.views) : "未計測", data.standardStartedAt ? String(data.cumulative.homeVisits) : "未計測", data.standardStartedAt ? String(data.cumulative.crowdForecastVisits) : "未計測", String(data.cumulative.planCreations), String(data.cumulative.planImageSaves), String(data.cumulative.planShares)],
      ["PVの記録開始日", data.pageViewsStartedAt ?? "未計測"],
      ["期間内UU・ページ別表示回数の新方式開始日", data.standardStartedAt ?? "未計測"],
      [],
      ["旧方式（参考値）", "日次UUの延べ数", "記事閲覧（同じタブ・同じ記事1回）", "TOP訪問（同じタブ1日1回）", "混雑予想訪問（同じタブ1日1回）"],
      ["期間合計", ...Object.values(data.legacy.period).map(String)],
      ["旧方式の累計", ...Object.values(data.legacy.cumulative).map(String)],
      [],
      ["人気記事", "スラッグ", "期間内閲覧数", "累計閲覧数"],
      ...data.topArticles.map((article) => [article.title, article.slug, String(article.views), String(article.cumulativeViews)]),
    ];
    const csv = `\uFEFF${rows.map((row) => (
      row.map((value) => `"${String(value || "").replace(/"/g, "\"\"")}"`).join(",")
    )).join("\r\n")}`;
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `site-analytics-${data.month ?? `${data.rangeDays}days`}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const summaries = [
    {
      label: `${periodLabel}の広告掲載ページPV`,
      value: data.advertisingPageViews || null,
      cumulative: null,
      detail: data.advertisingPageViews ? "/advertising の表示回数" : "/advertising の表示記録はありません",
      icon: PanelsTopLeft,
      tone: "text-[#8264a6] bg-[#f4effa]",
    },
    {
      label: data.month ? `${periodLabel}の月間PV数` : `${periodLabel}のPV数`,
      value: hasPageViews ? data.totalPageViews : null,
      cumulative: data.pageViewsStartedAt ? data.cumulative.pageViews : null,
      detail: hasPageViews
        ? `${todayDetail(data.todayPageViews)}記録開始後の1日平均 ${data.averagePageViews.toLocaleString("ja-JP")}PV`
        : "この期間のPVは未計測です",
      icon: PanelsTopLeft,
      tone: "text-[#8264a6] bg-[#f4effa]",
    },
    {
      label: `${periodLabel}のユニーク訪問者数（UU）`,
      value: data.periodUniqueVisitors,
      cumulative: data.standardStartedAt ? data.cumulative.uniqueVisitors : null,
      detail: hasStandard ? `${todayDetail(data.todayUniqueVisitors)}日次UU平均 ${data.averageDailyUniqueVisitors.toLocaleString("ja-JP")} ・ 最大 ${data.peakDailyUniqueVisitors.toLocaleString("ja-JP")}` : "この期間のUUは新方式で未計測です",
      icon: UsersRound,
      tone: "text-[#248a85] bg-[#eaf8f7]",
    },
    {
      label: `${periodLabel}の記事表示回数`,
      value: hasStandard ? data.totalViews : null,
      cumulative: data.standardStartedAt ? data.cumulative.views : null,
      detail: hasStandard ? `${todayDetail(data.todayViews)}1日平均 ${data.averageViews.toLocaleString("ja-JP")}回` : "新方式は未計測です",
      icon: Eye,
      tone: "text-pink bg-pink/10",
    },
    {
      label: `${periodLabel}のTOPページ表示回数`,
      value: hasStandard ? data.homeVisits : null,
      cumulative: data.standardStartedAt ? data.cumulative.homeVisits : null,
      detail: hasStandard ? `${todayDetail(data.todayHomeVisits)}1日平均 ${average(data.homeVisits, standardDays).toLocaleString("ja-JP")}回` : "新方式は未計測です",
      icon: Home,
      tone: "text-[#5687bd] bg-[#eef5fc]",
    },
    {
      label: `${periodLabel}の混雑予想ページ表示回数`,
      value: hasStandard ? data.crowdForecastVisits : null,
      cumulative: data.standardStartedAt ? data.cumulative.crowdForecastVisits : null,
      detail: hasStandard ? `${todayDetail(data.todayCrowdForecastVisits)}1日平均 ${average(data.crowdForecastVisits, standardDays).toLocaleString("ja-JP")}回` : "新方式は未計測です",
      icon: CalendarDays,
      tone: "text-[#368995] bg-[#edf8fa]",
    },
    {
      label: `${periodLabel}のプラン作成回数`,
      value: data.planCreations,
      cumulative: data.cumulative.planCreations,
      detail: `${todayDetail(data.todayPlanCreations)}1日平均 ${average(data.planCreations, data.rangeDays).toLocaleString("ja-JP")}件`,
      icon: ClipboardCheck,
      tone: "text-[#4d987a] bg-mint/10",
    },
    {
      label: `${periodLabel}の画像保存操作回数`,
      value: data.planImageSaves,
      cumulative: data.cumulative.planImageSaves,
      detail: `${todayDetail(data.todayPlanImageSaves)}1日平均 ${average(data.planImageSaves, data.rangeDays).toLocaleString("ja-JP")}件`,
      icon: ImageDown,
      tone: "text-[#bd7f3f] bg-[#fff5e9]",
    },
    {
      label: `${periodLabel}の共有完了回数`,
      value: data.planShares,
      cumulative: data.cumulative.planShares,
      detail: `${todayDetail(data.todayPlanShares)}1日平均 ${average(data.planShares, data.rangeDays).toLocaleString("ja-JP")}件`,
      icon: Share2,
      tone: "text-[#8264a6] bg-[#f4effa]",
    },
  ];

  return (
    <div className="mx-auto max-w-[1160px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <div className="flex flex-col gap-4 border-b border-pink/10 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="flex items-center gap-2 text-[10px] font-black tracking-[0.18em] text-pink">
            <BarChart3 size={15} aria-hidden="true" />
            ANALYTICS
          </p>
          <h1 className="mt-2 font-display text-[30px] font-semibold text-ink sm:text-[36px]">サイト分析</h1>
          <p className="mt-2 text-[12px] font-bold leading-6 text-ink/50">
            個人を直接識別する情報を保存せず、訪問・マイプラン利用・記事閲覧の傾向を確認します。
          </p>
        </div>
        <button
          type="button"
          onClick={downloadCsv}
          disabled={Boolean(setupError)}
          className="inline-flex min-h-11 w-fit items-center gap-2 rounded-xl border border-pink/20 bg-white px-4 text-[11px] font-black text-pink hover:bg-pink/[0.04] disabled:opacity-40"
        >
          <Download size={15} aria-hidden="true" />
          CSVを出力
        </button>
      </div>

      {setupError && (
        <p className="mt-5 rounded-xl border border-[#efd59a] bg-[#fff9ea] px-4 py-3 text-[11px] font-bold text-[#76582f]">
          {setupError}
        </p>
      )}

      <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <div className="flex flex-wrap gap-2" aria-label="集計期間">
          {[7, 30, 90].map((days) => (
            <Link
              key={days}
              href={`/admin/analytics?days=${days}`}
              className={`rounded-full px-4 py-2 text-[10px] font-black transition ${
                !data.month && data.rangeDays === days
                  ? "bg-pink text-white"
                  : "border border-pink/15 bg-white text-ink/45 hover:text-pink"
              }`}
              aria-current={!data.month && data.rangeDays === days ? "true" : undefined}
            >
              {days}日間
            </Link>
          ))}
        </div>
        <form action="/admin/analytics" method="get" className="flex min-w-0 flex-wrap items-end gap-2">
          <div className="min-w-0">
            <label htmlFor="analytics-month" className="mb-1.5 block text-[10px] font-black text-ink/50">月を指定</label>
            <input
              key={data.month ?? "days"}
              id="analytics-month"
              name="month"
              type="month"
              required
              min="0001-01"
              max={data.today.slice(0, 7)}
              defaultValue={data.month ?? data.today.slice(0, 7)}
              className="min-h-11 max-w-full rounded-xl border border-pink/20 bg-white px-3 text-[12px] font-bold text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-pink"
            />
          </div>
          <button type="submit" className="min-h-11 rounded-xl bg-pink px-4 text-[11px] font-black text-white hover:bg-pink/90">表示</button>
        </form>
      </div>
      <p className="mt-4 text-[12px] font-black text-ink" aria-live="polite">
        {periodLabel}：{formatLongDate(data.startDate)}〜{formatLongDate(data.endDate)}
      </p>
      {data.month === data.today.slice(0, 7) && (
        <p className="mt-1 text-[10px] font-bold text-ink/45">当月は今日までのデータを集計し、1日平均も今日までの日数で計算します。</p>
      )}
      {data.standardStartedAt && (
        <p className="mt-3 rounded-xl border border-pink/15 bg-pink/[0.04] px-4 py-3 text-[11px] font-bold leading-6 text-ink/60">
          UU・ページ別表示回数は{formatLongDate(data.standardStartedAt)}から新方式で計測しています。開始前の値は「旧方式の参考値」に保存しています。
        </p>
      )}
      <p className="mt-3 text-[10px] font-bold leading-5 text-ink/45">
        累計は各項目の計測開始から今日までの合計です。集計期間を切り替えても変わりません。
      </p>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {summaries.map(({ label, value, cumulative, detail, icon: Icon, tone }) => (
          <div key={label} className="min-w-0 rounded-2xl border border-ink/[0.07] bg-white p-5 shadow-soft">
            <span className={`grid h-10 w-10 place-items-center rounded-xl ${tone}`}>
              <Icon size={18} aria-hidden="true" />
            </span>
            <p className="mt-4 text-[10px] font-black text-ink/40">{label}</p>
            <strong className="mt-1 block font-display text-[30px] font-semibold text-ink">
              {value === null ? "未計測" : value.toLocaleString("ja-JP")}
            </strong>
            <div className="mt-3 border-t border-ink/[0.07] pt-3">
              <p className="text-[9px] font-black text-ink/40">累計</p>
              <strong className="mt-1 block break-words font-display text-[22px] font-semibold tabular-nums text-ink/70">
                {cumulative === null ? "未計測" : cumulative.toLocaleString("ja-JP")}
              </strong>
            </div>
            <p className="mt-1 text-[9px] font-bold text-ink/35">
              {detail}
            </p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[9px] font-bold leading-5 text-ink/35">
        PV・ページ別表示回数は表示ごとに加算し、再読み込みや再訪問、URLの検索条件が変わる移動も数えます。管理画面は含めません。
        <br />
        {pageViewCoverage}
        <br />
        UUは選択期間内の同じブラウザを1回として数えます。別端末・別ブラウザ・識別子の期限切れや削除後は別の訪問者になります。
        日別グラフは日次UUです。同じブラウザが別の日にも訪問するため、日別を足した値は期間内UUと一致しません。
        <br />
        プラン作成は空のプランに最初の予定を追加したとき、画像保存は保存操作の開始時、共有は端末の共有操作の完了時に数えます。
      </p>

      <section className="mt-5 rounded-2xl border border-ink/[0.07] bg-white p-5 shadow-soft">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-[14px] font-black text-ink">日別の推移</h2>
            <p className="mt-1 text-[9px] font-bold text-ink/35">日本時間の日付で集計</p>
          </div>
          <div className="grid grid-cols-3 gap-1.5 sm:flex sm:flex-wrap" aria-label="グラフの表示項目">
            {(Object.keys(METRICS) as MetricKey[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setMetric(key)}
                aria-pressed={metric === key}
                className={`min-h-9 rounded-full px-3 text-[9px] font-black transition ${
                  metric === key
                    ? "bg-ink text-white"
                    : "border border-ink/10 bg-white text-ink/45 hover:border-pink/25 hover:text-pink"
                }`}
              >
                {METRICS[key].shortLabel}
              </button>
            ))}
          </div>
        </div>

        <div
          className="mt-4 flex min-h-11 items-center justify-between gap-3 rounded-xl bg-ink/[0.035] px-4 py-2.5"
          aria-live="polite"
        >
          {selectedPoint ? (
            <>
              <span className="text-[10px] font-black text-ink/50">{formatLongDate(selectedPoint.date)}</span>
              <strong className="text-[12px] font-black text-ink">
                {metricConfig.label} {!metricRecorded(selectedPoint.date)
                  ? "未計測"
                  : `${metricValue(selectedPoint, metric).toLocaleString("ja-JP")}件`}
              </strong>
            </>
          ) : (
            <span className="text-[10px] font-bold text-ink/40">棒をクリックまたはタップすると、その日の件数を表示します。</span>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between gap-3">
          <span className="text-[9px] font-black text-ink/35">{metricConfig.label}</span>
          <span className="text-[9px] font-black text-ink/30">{!metricRecorded(data.endDate) ? "未計測" : `最大 ${maxValue.toLocaleString("ja-JP")}件`}</span>
        </div>
        <div className="mt-3 overflow-x-auto pb-2">
          <div
            className="flex h-[220px] min-w-max items-end gap-1.5 border-b border-ink/10"
            style={{ width: Math.max(620, data.daily.length * 20) }}
          >
            {data.daily.map((point, index) => {
              const value = metricValue(point, metric);
              const selected = point.date === selectedDate;
              const untracked = !metricRecorded(point.date);
              return (
                <div key={point.date} className="flex h-full min-w-[14px] flex-1 flex-col items-center justify-end">
                  <button
                    type="button"
                    onClick={() => setSelectedDate(point.date)}
                    aria-label={`${formatLongDate(point.date)}の${metricConfig.label}は${untracked ? "未計測" : `${value}件`}`}
                    aria-pressed={selected}
                    title={`${point.date}: ${untracked ? "未計測" : `${value}件`}`}
                    className="group flex h-[176px] w-full items-end rounded-t-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pink"
                  >
                    <span
                      className={`block w-full min-w-[8px] rounded-t-md transition ${
                        untracked ? "bg-ink/10" : selected ? `${metricConfig.selectedClass} ring-4` : metricConfig.barClass
                      }`}
                      style={{ height: value ? `${Math.max(6, (value / maxValue) * 100)}%` : "2px" }}
                    />
                  </button>
                  <span className="mt-2 h-4 text-[8px] font-bold text-ink/30">
                    {(data.daily.length <= 7 || index % Math.ceil(data.daily.length / 7) === 0)
                      ? formatShortDate(point.date)
                      : ""}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="mt-5 overflow-hidden rounded-2xl border border-ink/[0.07] bg-white shadow-soft">
        <div className="border-b border-ink/[0.07] px-5 py-4">
          <h2 className="text-[14px] font-black text-ink">人気記事</h2>
          <p className="mt-1 text-[9px] font-bold text-ink/35">新方式の選択期間内の記事表示回数順</p>
        </div>
        {data.topArticles.length > 0 ? data.topArticles.map((article, index) => (
          <div key={article.id} className="flex items-center gap-3 border-b border-ink/[0.06] px-5 py-4 last:border-0">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-pink/[0.07] text-[10px] font-black text-pink">
              {index + 1}
            </span>
            <div className="min-w-0 flex-1">
              <Link href={`/admin/articles/${article.id}`} className="line-clamp-1 text-[12px] font-black text-ink hover:text-pink">
                {article.title}
              </Link>
              <p className="mt-1 truncate text-[9px] font-bold text-ink/30">/articles/{article.slug}</p>
            </div>
            <div className="shrink-0 text-right">
              <strong className="text-[12px] font-black text-ink/55">
                {article.views.toLocaleString("ja-JP")} views
              </strong>
              <p className="mt-1 text-[9px] font-bold text-ink/40">
                累計 {article.cumulativeViews.toLocaleString("ja-JP")} views
              </p>
            </div>
          </div>
        )) : (
          <div className="px-5 py-14 text-center">
            <Eye size={26} className="mx-auto text-pink/30" />
            <p className="mt-3 text-[11px] font-black text-ink/40">この期間の新方式の記事表示データはまだありません</p>
          </div>
        )}
      </section>
      <details className="mt-5 rounded-2xl border border-ink/[0.07] bg-white p-5 text-[11px] font-bold leading-6 text-ink/60">
        <summary className="cursor-pointer font-black text-ink">旧方式の参考値</summary>
        <p className="mt-3">変更前のデータは保存しています。日次UUの延べ数やタブ単位の訪問数を、新方式のUU・表示回数に混ぜていません。</p>
        <dl className="mt-3 grid grid-cols-2 gap-2">
          <dt>日次UUの延べ数</dt><dd>{data.legacy.period.uniqueVisitors.toLocaleString("ja-JP")}</dd>
          <dt>記事閲覧（タブ内1回）</dt><dd>{data.legacy.period.views.toLocaleString("ja-JP")}</dd>
          <dt>TOP訪問（タブ内1日1回）</dt><dd>{data.legacy.period.homeVisits.toLocaleString("ja-JP")}</dd>
          <dt>混雑予想訪問（タブ内1日1回）</dt><dd>{data.legacy.period.crowdForecastVisits.toLocaleString("ja-JP")}</dd>
        </dl>
      </details>
    </div>
  );
}
