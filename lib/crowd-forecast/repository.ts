import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { unstable_cache } from "next/cache";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { PUBLIC_DAILY_CACHE_REVALIDATE_SECONDS, PUBLIC_CACHE_TAGS, revalidatePublicCrowdForecastData } from "@/lib/public-cache";
import {
  emptyState,
  japanDay,
  mergeForUpdate,
  projectPublic,
  pruneState,
  publishedMonthSettings,
  upgradeConfig,
  validateConfig,
} from "./model";
import { loadInputs } from "./sources";
import { fetchJma, mergeWeather } from "./weather";
import { fetchHolidays } from "./holidays";
import { monthRange } from "./date";
import type { ForecastState } from "./types";

type Row = {
  revision: number;
  payload: ForecastState | Record<string, never>;
  last_attempt_day: string | null;
  lease_until: string | null;
};
function client() {
  const c = getSupabaseAdminClient();
  if (!c) throw new Error("Supabaseのサーバー設定が必要です。");
  return c;
}
function unpack(row: Row, now = new Date()) {
  const saved = row.payload.config ? (row.payload as ForecastState) : emptyState();
  return {
    revision: Number(row.revision),
    state: {
      ...saved,
      config: upgradeConfig(saved.config),
      publishedMonths: publishedMonthSettings(saved, japanDay(now)),
      history: saved.history.map((entry) => ({ ...entry, config: upgradeConfig(entry.config) })),
    },
    lastAttempt: row.last_attempt_day,
    running: !!row.lease_until && Date.parse(row.lease_until) > Date.now(),
  };
}
export async function readForecast(now = new Date()) {
  const { data, error } = await client()
    .from("crowd_forecast_state")
    .select("revision,payload,last_attempt_day,lease_until")
    .eq("id", "main")
    .single();
  if (error || !data)
    throw new Error(
      "混雑予想の保存先が未設定か、読み取りに失敗しました。DBマイグレーションを確認してください。",
    );
  return unpack(data as Row, now);
}
async function write(
  revision: number,
  state: ForecastState,
  { token = null, refreshPublic = true }: { token?: string | null; refreshPublic?: boolean } = {},
) {
  const { data, error } = await client().rpc("crowd_forecast_write", {
    p_revision: revision,
    p_payload: state,
    p_token: token,
  });
  if (error) throw new Error("混雑予想の保存に失敗しました。");
  if (!data?.[0])
    throw new Error(
      "他の更新が行われました。再読み込みしてから保存してください。",
    );
  const saved = unpack(data[0] as Row);
  if (refreshPublic) revalidatePublicCrowdForecastData();
  return saved;
}

// Cache the saved state, not the time-dependent public projection: midnight and
// weather expiry must still be evaluated against the time of each API request.
const getCachedPublicForecastState = unstable_cache(
  async () => {
    const { state } = await readForecast();
    delete state.draft;
    return state;
  },
  ["public-crowd-forecast-state-v2"],
  { revalidate: PUBLIC_DAILY_CACHE_REVALIDATE_SECONDS, tags: [PUBLIC_CACHE_TAGS.crowdForecast] },
);

export async function readPublicForecast(now = new Date()) {
  try {
    return projectPublic(await getCachedPublicForecastState(), now);
  } catch {
    return projectPublic(emptyState(), now);
  }
}
async function readForEdit(revision: number, now: Date) {
  const current = await readForecast(now);
  if (current.revision !== revision || current.running)
    throw new Error("他の更新が行われています。再読み込みしてください。");
  return current.state;
}

export async function saveDraft(value: unknown, revision: number, now = new Date()) {
  const config = validateConfig(value);
  const state = await readForEdit(revision, now);
  return write(
    revision,
    { ...state, draft: { config, savedAt: now.toISOString() } },
    { refreshPublic: false },
  );
}

async function prepareMonth(
  value: unknown,
  revision: number,
  month: string,
  now: Date,
) {
  const today = japanDay(now);
  if (!monthRange(today, 2).includes(month))
    throw new Error("当月または翌月を選んでください。");

  const config = validateConfig(value);
  const current = await readForEdit(revision, now);
  const previousConfig = current.publishedMonths[month] ?? current.config;
  const state = {
    ...current,
    publishedMonths: { ...current.publishedMonths, [month]: config },
  };
  const inputs = await loadInputs(state, [month]);
  const recalculateToday = !current.days[today] || [config, previousConfig].some((c) =>
    c.overrides.some((o) => o.date === today),
  );
  const weather = mergeWeather(state.weatherCache, Object.keys(state.weatherCache));
  for (const input of inputs) {
    const previous = current.days[input.date]?.weather;
    if (previous && !weather[input.date]) weather[input.date] = previous;
  }
  // Previewing settings must keep today's already published display weather intact.
  const savedTodayWeather = current.days[today]?.weather;
  if (savedTodayWeather) weather[today] = savedTodayWeather;
  else delete weather[today];
  const calculated = mergeForUpdate(state, inputs, weather, now, recalculateToday);
  // A visibility change can also update the reason on an already frozen day.
  const previousAdjustments = new Map(previousConfig.overrides.map((item) => [item.date, item]));
  for (const item of config.overrides) {
    if (item.date >= today || !item.date.startsWith(month)) continue;
    const day = calculated.days[item.date];
    const previous = previousAdjustments.get(item.date);
    if (!day || !previous || (previous.publishReason ?? true) === (item.publishReason ?? true))
      continue;

    const oldReason = day.publicAdjustmentReason === undefined && previous.publishReason !== false
      ? previous.reason
      : day.publicAdjustmentReason;
    const publicAdjustmentReason = item.publishReason === false ? null : item.reason;
    const topics = oldReason && day.topics.at(-1) === oldReason
      ? day.topics.slice(0, -1)
      : day.topics;
    calculated.days[item.date] = {
      ...day,
      publicAdjustmentReason,
      topics: publicAdjustmentReason ? [...topics, publicAdjustmentReason] : topics,
    };
  }
  const days = Object.values(calculated.days)
    .filter((day) => day.input.date.startsWith(month))
    .sort((a, b) => a.input.date.localeCompare(b.input.date));
  // Recheck the reviewed result before writing in case the official inputs changed.
  const review = createHash("sha256")
    .update(JSON.stringify([
      revision,
      month,
      today,
      config,
      days.map((day) => ({ ...day, updatedAt: null })),
    ]))
    .digest("hex");
  return { calculated, current, previousConfig, config, days, review };
}

export async function previewConfig(value: unknown, revision: number, month: string, now = new Date()) {
  const { days, review } = await prepareMonth(value, revision, month, now);
  return { days, review };
}

export async function publishMonth(
  value: unknown,
  revision: number,
  month: string,
  review: string,
  now = new Date(),
) {
  const preview = await prepareMonth(value, revision, month, now);
  if (preview.review !== review)
    throw new Error("予想が変わりました。もう一度プレビューして確認してください。");
  const at = now.toISOString();
  return write(revision, {
    ...preview.calculated,
    draft: { config: preview.config, savedAt: at },
    history: [
      { at, config: preview.previousConfig, month },
      ...preview.current.history,
    ].slice(0, 20),
  });
}
export async function updateForecast(now = new Date()) {
  const today = japanDay(now),
    token = randomUUID();
  const { data, error } = await client().rpc("crowd_forecast_claim", {
    p_day: today,
    p_token: token,
  });
  if (error)
    throw new Error(
      "更新ロックを取得できませんでした。DB設定を確認してください。",
    );
  if (!data?.[0])
    return {
      skipped: true,
      reason: "本日の取得は実行済み、または更新中です。",
    };
  const { state, revision } = unpack(data[0] as Row, now);
  let weather = mergeWeather(
    state.weatherCache,
    Object.keys(state.weatherCache),
  );
  let next: ForecastState = { ...state, lastAttempt: today, error: null };
  try {
    // Refresh official dates in the batch; on failure keep the bundled/previously saved dates.
    try {
      Object.assign(next, await fetchHolidays());
    } catch {
      /* Existing dates remain authoritative within their published years. */
    }
    try {
      const fetched = await fetchJma(state.weatherCache, now);
      next.weatherCache = fetched.cache;
      weather = fetched.days;
    } catch {
      next.error =
        "気象庁の取得が遅れています。有効な保存済み予報を使用しています。";
    }
    const currentMonth = today.slice(0, 7);
    const months = Object.keys(state.publishedMonths)
      .filter((month) => month >= currentMonth)
      .sort();
    next = months.length
      ? mergeForUpdate(next, await loadInputs(next, months), weather, now)
      : pruneState(next, today);
    await write(revision, next, { token });
    return {
      skipped: false,
      count: Object.keys(next.days).length,
      weatherDelayed: !!next.error,
    };
  } catch (error) {
    await write(
      revision,
      {
        ...state,
        lastAttempt: today,
        error:
          "混雑予想の更新に失敗しました。次回更新まで公開済みの予想を保持します。",
      },
      { token },
    );
    throw error;
  }
}
export async function cleanupForecast(now = new Date()) {
  const current = await readForecast(now);
  if (current.running) return { skipped: true };
  await write(current.revision, pruneState(current.state, japanDay(now)));
  return { skipped: false };
}
