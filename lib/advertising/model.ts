export const positions = ["home-schedule", "home-latest", "crowd-calendar", "article-end"] as const;
export type Placement = typeof positions[number];
export const positionLabels: Record<Placement, string> = {
  "home-schedule": "トップ・今日のスケジュール直下",
  "home-latest": "トップ・最新記事直下",
  "crowd-calendar": "混雑予想・カレンダー下部",
  "article-end": "攻略記事・本文末尾",
};

export const planDetails = {
  shop: ["店舗紹介スポンサー", "web", "写真付き店舗カード", "トップの今日のスケジュール直下", "表示・クリック・CTR"],
  banner: ["バナースポンサー", "web", "完成画像または写真付きテンプレート", "トップ最新記事直下、混雑カレンダー下部、攻略記事本文末尾", "表示・クリック・CTR"],
  "article-material": ["素材提供型PR記事", "web", "提供素材を用いた記事制作", "Web攻略・特集記事、Instagramストーリーズ", "計測項目は個別に合意"],
  "article-visit": ["現地取材型PR記事", "web", "現地取材・撮影、記事制作", "Web攻略・特集記事、Instagramストーリーズ", "計測項目は個別に合意"],
  "ig-story": ["ストーリーズPR", "instagram", "画像・動画1〜3枚、リンクまたはメンション", "Instagramストーリーズ", "掲載終了後に利用可能なInsightsを報告"],
  "ig-feed": ["フィードPR", "instagram", "カルーセル5〜10枚、画像・文面制作", "Instagramフィード・ストーリーズ", "投稿14日後に利用可能なInsightsを報告"],
  "ig-reel": ["リールPR", "instagram", "30〜60秒の編集、テロップ・文面制作", "Instagramリール・ストーリーズ", "投稿14日後に利用可能なInsightsを報告"],
  "ig-feed-story": ["フィード＋ストーリーズ", "instagram", "フィード1投稿とストーリーズ", "Instagramフィード・ストーリーズ", "掲載形式に応じてInsightsを報告"],
  "ig-reel-story": ["リール＋ストーリーズ", "instagram", "リール1投稿とストーリーズ", "Instagramリール・ストーリーズ", "掲載形式に応じてInsightsを報告"],
  "ig-visit": ["現地体験・取材型PR", "instagram", "現地訪問・撮影。交通費・体験費等は個別見積もり", "Instagram投稿・ストーリーズ", "合意したInsightsを報告"],
  "set-light": ["ライトPRセット", "set", "ストーリーズ1回と店舗紹介", "Instagramストーリーズ、トップの今日のスケジュール直下", "Web集計とInstagramのInsights"],
  "set-standard": ["スタンダードPRセット", "set", "フィード1投稿とバナー", "InstagramフィードとWebのバナー掲載位置", "Web集計とInstagramのInsights"],
  "set-reel": ["リールPRセット", "set", "リール1投稿とバナー", "InstagramリールとWebのバナー掲載位置", "Web集計とInstagramのInsights"],
  "set-experience": ["体験型PRセット", "set", "体験・撮影、Instagram、Web PR記事、バナー、レポート", "Web記事・バナーとInstagram", "計測項目は個別に合意"],
} as const;

export type PlanId = keyof typeof planDetails;
export const inquiryPlanIds = (Object.keys(planDetails) as PlanId[]).filter((id) => planDetails[id][1] !== "set" && !["ig-story", "ig-feed-story", "ig-reel-story"].includes(id));
export type InquirySelection = { plan: PlanId; months: number; start_month: string | null };
export type InquiryEstimateItem = InquirySelection & { total: number | null; follower: number | null; discount?: number; storyPosts?: number };

export function includedStoryPosts(plan: PlanId, months: number) {
  return inquiryPlanIds.includes(plan) ? (plan === "shop" || plan === "banner" ? months : 1) : 0;
}

export function inquiryEstimate(plans: Plan[], selections: InquirySelection[], follower: Follower | null) {
  const items: InquiryEstimateItem[] = selections.map((selection) => {
    const price = quotePrice(plans, selection.plan, selection.months, follower);
    return { ...price, ...selection, total: price?.total ?? null, follower: price?.follower ?? (selection.plan.startsWith("ig-") ? follower?.count ?? null : null), discount: price?.discount ?? 0, storyPosts: includedStoryPosts(selection.plan, selection.months) };
  });
  const subtotal = items.reduce((sum, item) => sum + (item.total ?? 0), 0);
  return { items, subtotal, total: items.some((item) => item.total === null) ? null : subtotal, follower: items.find((item) => item.follower !== null)?.follower ?? null };
}

export function inquiryItemLabel(item: InquiryEstimateItem) {
  return planDetails[item.plan][0] + (item.start_month ? `（${item.start_month.slice(0, 7)}から${item.months}か月）` : "（日程個別調整）") + (item.storyPosts ? `・ストーリーズ${item.storyPosts}回付き` : "");
}

export function inquiryTotalLabel(estimate: { total?: number | null; subtotal?: number }) {
  if (estimate.total != null) return yen(estimate.total);
  return estimate.subtotal ? yen(estimate.subtotal) + " ＋ 個別見積もり分" : "個別見積もり";
}
export const shopDescriptionMaxLength = 27;
export type Plan = { id: PlanId; amounts: Record<string, number>; follower_half_yen: number | null; first_web_amount: number | null };
export type Campaign = { id: string; plan_id: "shop" | "banner"; enabled: boolean; starts_on: string; ends_on: string; discount: number; capacity: number; new_only: boolean; first_month_only: boolean; stackable: boolean };
export type Follower = { count: number; acquired_at: string; source: "manual" | "instagram" };
export type MediaMetric = { id: string; month: string; metric: string; value: number | Record<string, number>; source: "ga4" | "search-console" | "instagram"; method: "manual" | "api"; period_start: string; period_end: string; acquired_at: string; published: boolean; hidden: boolean; provisional: boolean };
export type Creative = { id: string; mode: "shop" | "image" | "template"; name: string; category: string | null; description: string; subcopy: string; alt: string; offer: string; credit: string; color: string; href: string; image?: string; token?: string; expiresAt?: string };

export function isPlan(value: string): value is PlanId { return Object.hasOwn(planDetails, value); }
export function webKind(id: PlanId) {
  if (id === "shop" || id === "set-light") return "shop";
  if (id === "banner" || id === "set-standard" || id === "set-reel" || id === "set-experience") return "banner";
  return null;
}
export function planMonths(id: PlanId): number[] {
  if (id === "shop" || id === "banner") return [1, 3, 6, 12];
  if (id.startsWith("set-") && id !== "set-experience") return [1, 3];
  if (id === "set-experience") return [1, 3, 6, 12];
  return [1];
}

export function jstDay(now = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
export function jstMonth(now = new Date()) { return jstDay(now).slice(0, 7) + "-01"; }
export function addMonths(month: string, count: number) {
  const date = new Date(month + "T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + count);
  return date.toISOString().slice(0, 10);
}
export function addDays(day: string, count: number) {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}
export function deadline(month: string, day: number) {
  return addMonths(month, -1).slice(0, 7) + "-" + String(day).padStart(2, "0");
}
export function yen(value: number) { return new Intl.NumberFormat("ja-JP").format(value) + "円"; }
export function ctr(clicks: number, impressions: number) { return impressions ? clicks / impressions * 100 : 0; }
export function spreadAmount(amount: number, months: number) {
  const each = Math.floor(amount / months);
  return Array.from({ length: months }, (_, index) => each + (index === 0 ? amount % months : 0));
}

export function quotePrice(plans: Plan[], id: PlanId, months: number, follower: Follower | null, campaign?: Campaign) {
  const plan = plans.find((item) => item.id === id);
  if (!plan || !planMonths(id).includes(months)) return null;
  const kind = webKind(id);
  const monthPrice = kind ? plans.find((item) => item.id === kind)?.amounts["1"] : undefined;
  let web = 0;
  let instagram = 0;
  let article = 0;
  let discount = 0;
  let monthlyWeb = spreadAmount(0, months);
  if (id === "shop" || id === "banner") {
    if (monthPrice === undefined || plan.amounts[String(months)] === undefined) return null;
    web = plan.amounts[String(months)];
    monthlyWeb = spreadAmount(web, months);
    if (campaign?.plan_id === kind && (months === 1 || campaign.stackable)) {
      monthlyWeb = monthlyWeb.map((amount, index) => campaign.first_month_only && index > 0 ? amount : Math.max(0, amount - campaign.discount));
      web = monthlyWeb.reduce((sum, amount) => sum + amount, 0);
    }
    discount = monthPrice * months - web;
  } else if (id.startsWith("article-")) {
    article = plan.amounts["1"];
    if (article === undefined) return null;
  } else {
    if (plan.follower_half_yen === null || follower === null) return null;
    instagram = Math.floor((follower.count * plan.follower_half_yen + 1) / 2);
    if (kind) {
      if (monthPrice === undefined || plan.first_web_amount === null) return null;
      web = plan.first_web_amount + monthPrice * (months - 1);
      monthlyWeb = [plan.first_web_amount, ...Array<number>(months - 1).fill(monthPrice)];
      discount = monthPrice * months - web;
    }
  }
  const total = web + instagram + article;
  return {
    web, instagram, article, monthlyWeb, total, discount, standalone: total + discount,
    follower: plan.follower_half_yen === null ? null : follower?.count ?? null,
    followerDate: plan.follower_half_yen === null ? null : follower?.acquired_at ?? null,
    followerHalfYen: plan.follower_half_yen, unitWeb: monthPrice ?? null,
  };
}

export function shuffled<T>(values: T[], random = Math.random) {
  const result = [...values];
  for (let last = result.length - 1; last > 0; last--) {
    const index = Math.floor(random() * (last + 1));
    [result[last], result[index]] = [result[index], result[last]];
  }
  return result;
}

export const metricLabels: Record<string, string> = {
  ga_views: "月間PV", ga_users: "月間アクティブユーザー", ga_sessions: "月間セッション",
  ga_age: "年齢層", ga_gender: "性別", ga_region: "居住地域",
  search_clicks: "Google検索クリック", search_impressions: "Google検索表示回数",
  search_ctr: "Google検索CTR（%）", search_position: "検索平均掲載順位",
  ig_reach: "Instagram月間リーチ", ig_views: "Instagram月間閲覧数",
  ig_age: "Instagramフォロワー年齢層", ig_gender: "Instagramフォロワー性別", ig_region: "Instagramフォロワー居住地域",
};
