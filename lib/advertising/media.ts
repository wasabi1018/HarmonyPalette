import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes, sign } from "node:crypto";
import { addDays, addMonths, jstDay, jstMonth, type MediaMetric } from "./model";
import { adDb, checked } from "./repository";

type Range = { month: string; end: string; exclusiveEnd: string };
type Value = Pick<MediaMetric, "metric" | "value">;
type Fetcher = typeof fetch;
type Config = { account: string; version: string; token: string; expires: string | null };
class ProviderError extends Error {}
export function monthRange(month: string): Range {
  const exclusiveEnd = addMonths(month, 1);
  return { month, end: addDays(exclusiveEnd, -1), exclusiveEnd };
}
async function provider<T>(url: string | URL, init: RequestInit = {}, request: Fetcher = fetch): Promise<T> {
  const response = await request(url, { ...init, signal: AbortSignal.timeout(5500), cache: "no-store", redirect: "error" });
  if (!response.ok) throw new ProviderError("http_" + response.status);
  return response.json() as Promise<T>;
}
function finite(value: unknown): number | null {
  if ((typeof value !== "number" && typeof value !== "string") || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}
type GaResponse = { metadata?: { subjectToThresholding?: boolean; dataLossFromOtherRow?: boolean; samplingMetadatas?: unknown[] }; rows?: { dimensionValues?: { value: string }[]; metricValues: { value: string }[] }[] };
type GraphItem = { name: string; total_value?: { value?: number; breakdowns?: { results: { dimension_values: string[]; value: number }[] }[] }; values?: { value: number }[] };
type GraphRows = { data?: GraphItem[] };

async function googleToken(request: Fetcher) {
  const serviceEmail = process.env.AD_GOOGLE_CLIENT_EMAIL;
  const privateKey = process.env.AD_GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!serviceEmail || !privateKey) throw new ProviderError("google_credentials_missing");
  const now = Math.floor(Date.now() / 1000);
  const pack = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const aud = "https://oauth2.googleapis.com/token";
  const assertion = pack({ alg: "RS256", typ: "JWT" }) + "." + pack({
    iss: serviceEmail, scope: "https://www.googleapis.com/auth/analytics.readonly https://www.googleapis.com/auth/webmasters.readonly", aud, iat: now, exp: now + 3600,
  });
  const token = await provider<{ access_token?: string }>(aud, {
    method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: assertion + "." + sign("RSA-SHA256", Buffer.from(assertion), privateKey).toString("base64url") }),
  }, request);
  if (!token.access_token) throw new ProviderError("google_token_missing");
  return token.access_token;
}
const googleHeaders = (token: string) => ({ Authorization: "Bearer " + token, "Content-Type": "application/json" });

export async function readGa(property: string, token: string, range: Range, request: Fetcher = fetch): Promise<Value[]> {
  if (!/^\d+$/.test(property)) throw new ProviderError("ga4_property_invalid");
  const run = (metrics: string[], dimensions: string[] = []) => provider<GaResponse>("https://analyticsdata.googleapis.com/v1beta/properties/" + property + ":runReport", {
    method: "POST", headers: googleHeaders(token), body: JSON.stringify({
      dateRanges: [{ startDate: range.month, endDate: range.end }], metrics: metrics.map((name) => ({ name })),
      dimensions: dimensions.map((name) => ({ name })), limit: 15,
      ...(dimensions.length ? { orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }] } : {}),
    }),
  }, request);
  const ids = ["ga_views", "ga_users", "ga_sessions"];
  const result = await run(["screenPageViews", "activeUsers", "sessions"]);
  const values: Value[] = result.rows?.[0]?.metricValues.flatMap(({ value }, i) => {
    const n = finite(value);
    return ids[i] && n !== null ? [{ metric: ids[i], value: n }] : [];
  }) ?? [];
  const breakdowns = [["userAgeBracket", "ga_age"], ["userGender", "ga_gender"], ["region", "ga_region"]];
  const optional = await Promise.allSettled(breakdowns.map(async ([dimension, metric]) => {
    const data = await run(["activeUsers"], [dimension]);
    if (!data.metadata || data.metadata.subjectToThresholding || data.metadata.dataLossFromOtherRow || data.metadata.samplingMetadatas?.length) return null;
    const pairs = (data.rows ?? []).flatMap((row) => {
      const name = row.dimensionValues?.[0]?.value;
      const count = finite(row.metricValues[0]?.value);
      return name && !["unknown", "(not set)", "(other)"].includes(name) && count !== null && count >= 10 ? [[name, count] as const] : [];
    });
    return pairs.length ? { metric, value: Object.fromEntries(pairs) } : null;
  }));
  for (const item of optional) if (item.status === "fulfilled" && item.value) values.push(item.value);
  if (!values.length) throw new ProviderError("ga4_data_unavailable");
  return values;
}

export async function readSearch(site: string, token: string, range: Range, request: Fetcher = fetch): Promise<Value[]> {
  const data = await provider<{ rows?: { clicks: number; impressions: number; ctr: number; position: number }[] }>(
    "https://www.googleapis.com/webmasters/v3/sites/" + encodeURIComponent(site) + "/searchAnalytics/query",
    { method: "POST", headers: googleHeaders(token), body: JSON.stringify({ startDate: range.month, endDate: range.end, type: "web", dataState: "final", rowLimit: 1 }) }, request,
  );
  const row = data.rows?.[0];
  if (!row) throw new ProviderError("search_data_unavailable");
  return [["search_clicks", row.clicks], ["search_impressions", row.impressions], ["search_ctr", row.ctr * 100], ["search_position", row.position]].flatMap(([metric, value]) => {
    const parsed = finite(value);
    return parsed === null ? [] : [{ metric: String(metric), value: parsed }];
  });
}

function encryptionKey() {
  const secret = process.env.AD_SIGNING_SECRET;
  if (!secret || secret.length < 32) throw new ProviderError("token_encryption_unconfigured");
  return createHash("sha256").update("instagram-token:" + secret).digest();
}
function encrypt(token: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
}
function decrypt(value: string) {
  const data = Buffer.from(value, "base64url");
  const cipher = createDecipheriv("aes-256-gcm", encryptionKey(), data.subarray(0, 12));
  cipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString("utf8");
}
async function instagramConfig(): Promise<Config> {
  const account = process.env.AD_INSTAGRAM_ACCOUNT_ID || "";
  const version = process.env.AD_INSTAGRAM_GRAPH_VERSION || "";
  const token = process.env.AD_INSTAGRAM_ACCESS_TOKEN || "";
  const expires = process.env.AD_INSTAGRAM_TOKEN_EXPIRES_AT || null;
  if (!/^\d+$/.test(account) || !/^v\d+\.\d+$/.test(version) || !token) throw new ProviderError("instagram_credentials_missing");
  const item = checked(await adDb().from("advertising_integration_secrets").select("encrypted,expires_at").eq("id", "instagram:" + account).limit(1))[0];
  if (item && Date.parse(item.expires_at) > Math.max(Date.now(), expires ? Date.parse(expires) : 0)) {
    return { account, version, token: decrypt(item.encrypted), expires: item.expires_at };
  }
  return { account, version, token, expires };
}
async function graph<T>(config: Config, path: string, params: Record<string, string>, request: Fetcher = fetch) {
  const url = new URL("https://graph.instagram.com/" + config.version + "/" + path);
  url.search = new URLSearchParams(params).toString();
  return provider<T>(url, { headers: { Authorization: "Bearer " + config.token } }, request);
}

async function refreshToken(config: Config, request: Fetcher) {
  if (!config.expires || Date.parse(config.expires) - Date.now() > 10 * 86400000) return config;
  if (Date.parse(config.expires) <= Date.now()) throw new ProviderError("instagram_reauthorization_required");
  const url = new URL("https://graph.instagram.com/refresh_access_token");
  url.searchParams.set("grant_type", "ig_refresh_token");
  url.searchParams.set("access_token", config.token);
  const data = await provider<{ access_token?: string; expires_in?: number }>(url, {}, request);
  if (!data.access_token || !data.expires_in) throw new ProviderError("instagram_refresh_failed");
  const expires = new Date(Date.now() + data.expires_in * 1000).toISOString();
  const { error } = await adDb().from("advertising_integration_secrets").upsert({ id: "instagram:" + config.account, encrypted: encrypt(data.access_token), expires_at: expires });
  if (error) throw new ProviderError("instagram_token_storage_failed");
  return { ...config, token: data.access_token, expires };
}
function epoch(day: string) { return String(Date.parse(day + "T00:00:00+09:00") / 1000); }

export async function readInstagram(config: Config, range: Range, request: Fetcher = fetch, includeDemographics = false): Promise<Value[]> {
  const stats = ["reach", "views"];
  const response = await Promise.allSettled(stats.map(async (metric) => {
    const data = await graph<GraphRows>(config, config.account + "/insights", {
      metric, period: "day", metric_type: "total_value", since: epoch(range.month), until: String(Number(epoch(range.exclusiveEnd)) - 1),
    }, request);
    // A per-day values array is deliberately excluded from monthly unique totals.
    const value = finite(data.data?.find((item) => item.name === metric)?.total_value?.value);
    return value === null ? [] : [{ metric: "ig_" + metric, value }];
  }));
  const result: Value[] = response.flatMap((row) => row.status === "fulfilled" ? row.value : []);
  if (includeDemographics) {
    const breakdowns = [["age", "ig_age"], ["gender", "ig_gender"], ["country", "ig_region"]];
    const audiences = await Promise.allSettled(breakdowns.map(async ([breakdown, metric]) => {
      const stats = await graph<GraphRows>(config, config.account + "/insights", {
        metric: "follower_demographics", period: "lifetime", timeframe: "prev_month", breakdown, metric_type: "total_value",
      }, request);
      const values = stats.data?.find((row) => row.name === "follower_demographics")?.total_value?.breakdowns?.flatMap((part) => part.results) ?? [];
      const groups = Object.fromEntries(values.flatMap((item) => {
        const label = item.dimension_values[0];
        const count = finite(item.value);
        return label && count !== null && count >= 10 ? [[label, count]] : [];
      }));
      return Object.keys(groups).length ? [{ metric, value: groups }] : [];
    }));
    result.push(...audiences.flatMap((row) => row.status === "fulfilled" ? row.value : []));
  }
  if (!result.length) throw new ProviderError("instagram_monthly_totals_unavailable");
  return result;
}
function safeError(error: unknown) { return error instanceof ProviderError ? error.message : "advertising_provider_error"; }
async function log(key: string, kind: string, error?: unknown) {
  const result = await adDb().from("advertising_job_logs").upsert({ key, kind, finished_at: new Date().toISOString(), ok: !error, error: error ? safeError(error) : null });
  if (result.error) throw new Error("media_log_failed");
}
export async function collectMedia(month: string, manual = false, request: Fetcher = fetch) {
  const db = adDb();
  const today = jstDay();
  const range = monthRange(month);
  const collectMonth = month < jstMonth();
  const stamp = manual ? new Date().toISOString() : today;
  const record = async (source: MediaMetric["source"], get: () => Promise<Value[]>) => {
    try {
      const values = await get();
      if (values.length) {
        const result = await db.from("advertising_media_metrics").insert(values.map(({ metric, value }) => ({
          month, metric, value, source, method: "api", period_start: range.month, period_end: range.end, provisional: true, published: false,
        })));
        if (result.error) throw new ProviderError("metric_storage_failed");
      }
      await log("media:" + source + ":" + month + ":" + stamp, "media-" + source);
    } catch (error) { await log("media:" + source + ":" + month + ":" + stamp, "media-" + source, error); }
  };
  const tasks: Promise<void>[] = [];
  const property = process.env.AD_GA4_PROPERTY_ID;
  const site = process.env.AD_SEARCH_CONSOLE_SITE;
  if (collectMonth && (property || site)) {
    const token = googleToken(request);
    if (property) tasks.push(record("ga4", async () => readGa(property, await token, range, request)));
    if (site) tasks.push(record("search-console", async () => readSearch(site, await token, range, request)));
  }
  if (process.env.AD_INSTAGRAM_ACCOUNT_ID) {
    const config = instagramConfig().then((value) => refreshToken(value, request));
    tasks.push((async () => {
      try {
        const ig = await config;
        const data = await graph<{ followers_count?: number }>(ig, ig.account, { fields: "followers_count" }, request);
        const count = finite(data.followers_count);
        if (count === null || !Number.isInteger(count) || count > 100000000) throw new ProviderError("instagram_followers_unavailable");
        const saved = await db.from("advertising_follower_snapshots").insert({ count, source: "instagram" });
        if (saved.error) throw new ProviderError("follower_storage_failed");
        await log("followers:" + stamp, "instagram-followers");
      } catch (error) { await log("followers:" + stamp, "instagram-followers", error); }
    })());
    if (collectMonth) {
      const demographics = month === addMonths(jstMonth(), -1) && Number(today.slice(-2)) >= 3;
      tasks.push(record("instagram", async () => readInstagram(await config, range, request, demographics)));
    }
  }
  await Promise.all(tasks);
  if (collectMonth && (manual || Number(today.slice(-2)) >= 5)) {
    const { error } = await db.rpc("advertising_publish_metrics", { month_: month });
    if (error) throw new Error("metric_publish_failed");
  }
}

export async function collectProject(id: string, request: Fetcher = fetch, automated = false, confirmFromApi = automated) {
  const db = adDb();
  const row = checked(await db.from("instagram_pr_projects").select("*").eq("id", id).single());
  try {
    if (!/^\d+$/.test(row.media_id ?? "") || !row.posted_at) throw new ProviderError("instagram_media_id_missing");
    const config = await instagramConfig();
    const list = row.format === "story" ? ["views", "reach", "navigation"] : ["views", "reach", "likes", "comments", "saved", "shares"];
    const responses = await Promise.allSettled(list.map(async (metric) => {
      const data = await graph<GraphRows>(config, row.media_id + "/insights", { metric }, request);
      const item = data.data?.find((item) => item.name === metric);
      const value = finite(item?.total_value?.value ?? (item?.values?.length === 1 ? item.values[0].value : null));
      return value === null ? [] : [[metric, value] as const];
    }));
    const found = Object.fromEntries(responses.flatMap((item) => item.status === "fulfilled" ? item.value : []));
    if (!Object.keys(found).length) throw new ProviderError("instagram_post_insights_unavailable");
    const update = await db.from("instagram_pr_projects").update({
      insights: { ...row.insights, ...found },
      insights_at: new Date().toISOString(),
      insights_confirmed: row.insights_confirmed || (confirmFromApi && typeof found.views === "number" && typeof found.reach === "number"),
    }).eq("id", id);
    if (update.error) throw new ProviderError("instagram_project_metrics_store_failed");
    await log("project:" + id + ":" + jstDay(), "instagram-project");
  } catch (error) {
    await log("project:" + id + ":" + jstDay(), "instagram-project", error);
    if (!automated) throw error;
  }
}
