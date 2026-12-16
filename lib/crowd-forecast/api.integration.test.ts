import assert from "node:assert/strict";
import { before, beforeEach, after, mock, test } from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { addDays, japanDay, monthRange } from "./date";
import { calculate, DEFAULT_CONFIG, emptyState } from "./model";
import type { DayInput, Weather } from "./types";

const db = new PGlite();
const today = japanDay(),
  tomorrow = addDays(today, 1);
const [currentMonth, nextMonth] = monthRange(today, 2);
const nextMonthFirst = `${nextMonth}-01`;
let authorized = false,
  external = 0,
  reads = 0,
  nextMonthOpening = "10:00:00";
const client = {
  from: () => ({
    select: () => ({
      eq: () => ({
        single: async () => {
          reads++;
          const r = await db.query(
            "select * from public.crowd_forecast_state where id='main'",
          );
          return { data: r.rows[0], error: null };
        },
      }),
    }),
  }),
  rpc: async (name: string, args: Record<string, unknown>) => {
    const sql =
      name === "crowd_forecast_claim"
        ? "select * from public.crowd_forecast_claim($1::date,$2::uuid)"
        : "select * from public.crowd_forecast_write($1::bigint,$2::jsonb,$3::uuid)";
    const values =
      name === "crowd_forecast_claim"
        ? [args.p_day, args.p_token]
        : [args.p_revision, JSON.stringify(args.p_payload), args.p_token];
    return {
      data: (await db.query<{ revision: number }>(sql, values)).rows,
      error: null,
    };
  },
};
const moduleUrl = (p: string) => pathToFileURL(resolve(__dirname, p));
const publicCache = new Map<string, { value: unknown; tags: string[] }>();
let invalidatedTags: string[] = [], invalidatedPaths: string[] = [];
mock.module("next/cache", {
  namedExports: {
    unstable_cache: (callback: (...args: unknown[]) => Promise<unknown>, keys: string[], options: { tags: string[] }) => async (...args: unknown[]) => {
      const key = JSON.stringify([keys, args]);
      if (publicCache.has(key)) return structuredClone(publicCache.get(key)!.value);
      const value = await callback(...args);
      publicCache.set(key, { value: structuredClone(value), tags: options.tags });
      return value;
    },
    revalidateTag: (tag: string) => {
      invalidatedTags.push(tag);
      for (const [key, entry] of publicCache) if (entry.tags.includes(tag)) publicCache.delete(key);
    },
    revalidatePath: (path: string) => { invalidatedPaths.push(path); },
  },
});
mock.module("server-only", { defaultExport: {} });
mock.module(moduleUrl("../supabase/server.ts"), {
  namedExports: {
    getSupabaseAdminClient: () => client,
    assertImportAuthorization: async () =>
      authorized
        ? { ok: true }
        : {
            ok: false,
            status: 401,
            message: "管理者としてログインしてください。",
          },
  },
});
mock.module(moduleUrl("../supabase/character-repository.ts"), {
  namedExports: {
    getRegisteredCharacters: async () => [
      { id: "kuromi", name: "クロミ", birthdayMonth: 10, birthdayDay: 31 },
    ],
  },
});
mock.module(moduleUrl("../supabase/schedule-repository.ts"), {
  namedExports: {
    getPublishedParkOperatingDays: async () =>
      [...new Set([today, tomorrow, nextMonthFirst])].map((date) => ({
        operation_date: date,
        operating_status: "open",
        opening_time: date === nextMonthFirst ? nextMonthOpening : "10:00:00",
        closing_time: "20:00:00",
      })),
    getPublishedSchedules: async () => [
      {
        id: "event",
        kind: "event",
        event_date: tomorrow,
        end_date: tomorrow,
        verification_status: "verified",
        source_id: "official",
        schedule_type: "show",
        location: "stage",
        start_time: "12:00",
      },
      ...Array.from({ length: 24 }, (_, i) => ({
        id: `fan${i}`,
        kind: "greeting",
        event_date: tomorrow,
        end_date: null,
        verification_status: "verified",
        source_id: "harmonyland-funstudio",
        schedule_type: "ファンスタジオ",
        location: `${101 + (i % 3)}号室`,
        start_time: `${10 + Math.floor(i / 3)}:00`,
      })),
      // Multiple characters in the same room and time must not inflate slot counts.
      {
        id: "duplicate",
        kind: "greeting",
        event_date: tomorrow,
        end_date: null,
        verification_status: "verified",
        source_id: "harmonyland-funstudio",
        schedule_type: "ファンスタジオ",
        location: "１０１号室",
        start_time: "10:00",
      },
    ],
  },
});
let repository: typeof import("./repository"),
  publicRoute: typeof import("@/app/api/crowd-forecast/route"),
  adminRoute: typeof import("@/app/api/admin/crowd-forecast/route"),
  cron: typeof import("@/app/api/cron/crowd-forecast/route");
before(async () => {
  await db.exec(
    "create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;",
  );
  await db.exec(
    readFileSync(
      resolve(
        __dirname,
        "../../supabase/migrations/20261018043350_crowd_forecast.sql",
      ),
      "utf8",
    ),
  );
  repository = await import("./repository");
  publicRoute = await import("@/app/api/crowd-forecast/route");
  adminRoute = await import("@/app/api/admin/crowd-forecast/route");
  cron = await import("@/app/api/cron/crowd-forecast/route");
});
beforeEach(async () => {
  await db.exec(
    "reset role;update public.crowd_forecast_state set payload='{}',revision=0,lease_token=null,lease_until=null,last_attempt_day=null;set role service_role;",
  );
  authorized = false;
  external = 0;
  reads = 0;
  nextMonthOpening = "10:00:00";
  publicCache.clear();
  invalidatedTags = [];
  invalidatedPaths = [];
});
after(async () => {
  await db.close();
});
const request = (body: object, origin = "https://local.test") =>
  new Request("https://local.test/api/admin/crowd-forecast", {
    method: "POST",
    headers: { origin, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

async function reviewAndPublish(config: unknown, revision: number, month: string, now = new Date()) {
  const preview = await repository.previewConfig(config, revision, month, now);
  return repository.publishMonth(config, revision, month, preview.review, now);
}

test("公開GETは保存済みデータだけを読み、取得・計算・DB書き込みを行わない", async () => {
  const restore = mock.method(globalThis, "fetch", async () => {
    external++;
    throw new Error("Unexpected network");
  });
  const response = await publicRoute.GET(
    new Request("https://local.test/api/crowd-forecast"),
  );
  assert.equal(response.status, 200);
  assert.equal(external, 0);
  assert.equal(reads, 1);
  await publicRoute.GET(new Request(`https://local.test/api/crowd-forecast?date=${tomorrow}`));
  assert.equal(reads, 1, "repeat public reads share saved state without another DB query");
  assert.equal(
    (
      await db.query<{ revision: number }>(
        "select revision from public.crowd_forecast_state",
      )
    ).rows[0].revision,
    0,
  );
  assert.doesNotMatch(
    await response.text(),
    /threshold|score|birthdays|factor/,
  );
  restore.mock.restore();
});
test("旧設定・履歴を読み込み時に変換し、保存前のDBと当日・過去日の予想を維持", async () => {
  authorized = true;
  const state = emptyState(), at = new Date(), yesterday = addDays(today, -1);
  const oldConfig = structuredClone(DEFAULT_CONFIG);
  oldConfig.weekday.beforeHoliday = 30;
  oldConfig.weekday.afterHoliday = 30;
  oldConfig.fan.medium = 3;
  oldConfig.fan.high = 5;
  for (const date of [yesterday, today, tomorrow]) {
    const input: DayInput = { date, status: "open", opening: "10:00", closing: "17:00",
      schedule: "published", fan: "published", slots: 33, rooms: [101, 102, 103],
      baselineDensities: [], birthdays: [] };
    state.days[date] = calculate(input, oldConfig, state.holidays, null, at);
  }
  const legacyConfig = { ...oldConfig,
    weekday: { normal: 25, adjacent: 30, saturday: 60, sunday: 55, holiday: 60 } };
  const payload = { ...state, config: legacyConfig,
    history: [{ at: at.toISOString(), config: legacyConfig }] };
  await client.rpc("crowd_forecast_write", { p_revision: 0, p_payload: payload, p_token: null });
  const readRow = async () => (await db.query<{ payload: unknown; revision: number }>(
    "select payload,revision from public.crowd_forecast_state")).rows[0];
  const before = await readRow();
  const response = await adminRoute.GET(new Request("https://local.test/api/admin/crowd-forecast"));
  assert.equal(response.status, 200);
  const loaded = await response.json();
  assert.deepEqual(loaded.state.config.weekday, DEFAULT_CONFIG.weekday);
  assert.deepEqual(loaded.state.config.fan, DEFAULT_CONFIG.fan);
  assert.deepEqual(loaded.state.history[0].config, loaded.state.config);
  assert.deepEqual(loaded.state.days, state.days);
  const month = tomorrow.slice(0, 7);
  const preview = await repository.previewConfig(legacyConfig, 1, month, at);
  const previewDay = (date: string) => preview.days.find((day) => day.input.date === date);
  if (today.startsWith(month)) assert.deepEqual(previewDay(today), state.days[today]);
  if (yesterday.startsWith(month)) assert.deepEqual(previewDay(yesterday), state.days[yesterday]);
  assert.equal(previewDay(tomorrow)?.breakdown.fan, 1);
  assert.equal(previewDay(tomorrow)?.input.slots, 24);
  assert.equal(previewDay(tomorrow)?.threeRooms, true);
  assert.deepEqual(await readRow(), before);
  loaded.state.config.weekday.beforeHoliday = 18;
  loaded.state.config.weekday.afterHoliday = 46;
  await reviewAndPublish(loaded.state.config, 1, month, at);
  const saved = await repository.readForecast();
  assert.equal(saved.revision, 2);
  assert.deepEqual(saved.state.publishedMonths[month]?.weekday, loaded.state.config.weekday);
  assert.deepEqual(saved.state.history[0].config.weekday, DEFAULT_CONFIG.weekday);
  assert.deepEqual(saved.state.days[today], state.days[today]);
  assert.equal(saved.state.days[tomorrow].breakdown.fan, 1);
});

test("共有キャッシュがあっても公開DTOの日本日付・表示月はリクエスト時刻で決まる", async () => {
  const before = await repository.readPublicForecast(new Date("2026-11-30T14:59:00Z"));
  const after = await repository.readPublicForecast(new Date("2026-11-30T15:01:00Z"));
  assert.equal(before.today, "2026-11-30");
  assert.equal(after.today, "2026-12-01");
  assert.equal(before.months[0], "2026-11");
  assert.equal(after.months[0], "2026-12");
  assert.equal(reads, 1);
});

test("過去月整理の保存も公開キャッシュを更新し、リース中のスキップでは破棄しない", async () => {
  await repository.readPublicForecast();
  await repository.cleanupForecast();
  assert.deepEqual(invalidatedTags, ["public-crowd-forecast"]);
  await repository.readPublicForecast();
  assert.equal(reads, 3);
  await db.exec("reset role; update public.crowd_forecast_state set lease_until=now()+interval '5 minutes'; set role service_role;");
  assert.equal((await repository.cleanupForecast()).skipped, true);
  assert.equal(invalidatedTags.length, 1);
});

test("未認証の保存・取得・cron、別Originの保存を拒否", async () => {
  assert.equal(
    (await adminRoute.GET(new Request("https://local.test"))).status,
    401,
  );
  assert.equal(
    (await adminRoute.POST(request({ action: "refresh" }))).status,
    401,
  );
  assert.equal((await cron.GET(new Request("https://local.test"))).status, 401);
  authorized = true;
  assert.equal(
    (
      await adminRoute.POST(
        request({ action: "refresh" }, "https://other.test"),
      )
    ).status,
    403,
  );
  assert.equal(reads, 0);
});
test("翌月の下書き保存・定期更新・プレビューを経て、明示した月だけを公開できる", async () => {
  authorized = true;
  const c = structuredClone(DEFAULT_CONFIG);
  c.months = 1;
  const privateDate = addDays(nextMonthFirst, 1);
  c.overrides = [
    {
      date: nextMonthFirst,
      points: 1,
      level: "",
      weather: "",
      reason: "公開する調整理由",
      note: "SECRET_INTERNAL",
    },
    {
      date: privateDate,
      points: 0,
      level: "busy",
      weather: "",
      reason: "SECRET_PRIVATE_REASON",
      publishReason: false,
      note: "",
    },
  ];
  const state = emptyState();
  state.config.months = 1;
  state.publishedMonths = { [currentMonth]: null };
  await client.rpc("crowd_forecast_write", { p_revision: 0, p_payload: state, p_token: null });

  assert.deepEqual((await repository.readPublicForecast()).months, [currentMonth]);
  assert.equal((await adminRoute.POST(request({ action: "saveDraft", config: c, revision: 1 }))).status, 200);
  assert.deepEqual(invalidatedTags, []);
  const admin = await adminRoute.GET(new Request("https://local.test/api/admin/crowd-forecast"));
  assert.deepEqual((await admin.json()).state.draft.config.overrides, c.overrides);
  const publicRead = () => publicRoute.GET(new Request("https://local.test/api/crowd-forecast"));
  assert.deepEqual((await (await publicRead()).json()).months, [currentMonth]);

  const restore = mock.method(globalThis, "fetch", async () => {
    throw new Error("Use bundled holidays and cached weather");
  });
  try {
    await repository.updateForecast(new Date(`${today}T12:00:00+09:00`));
  } finally {
    restore.mock.restore();
  }
  const afterRefresh = await repository.readForecast();
  assert.equal(afterRefresh.state.days[nextMonthFirst], undefined);
  assert.deepEqual(afterRefresh.state.draft?.config.overrides, c.overrides);
  const args = { config: c, revision: afterRefresh.revision, month: nextMonth };
  assert.equal((await adminRoute.POST(request({ action: "save", ...args }))).status, 400);
  assert.equal((await adminRoute.POST(request({ action: "publish", ...args }))).status, 400);
  const getPreview = async () => {
    const response = await adminRoute.POST(request({ action: "preview", ...args }));
    assert.equal(response.status, 200);
    return response.json();
  };
  const preview = await getPreview();
  assert.equal(preview.days[0].input.date, nextMonthFirst);
  assert.ok(preview.days[0].topics.includes("公開する調整理由"));
  assert.equal(preview.days[1].level, "busy");
  assert.doesNotMatch(JSON.stringify(preview.days), /SECRET_PRIVATE_REASON/);
  assert.deepEqual((await (await publicRead()).json()).months, [currentMonth]);

  nextMonthOpening = "12:00:00";
  const stale = await adminRoute.POST(request({ action: "publish", ...args, review: preview.review }));
  assert.equal(stale.status, 400);
  assert.match((await stale.json()).error, /もう一度プレビュー/);
  assert.equal((await repository.readForecast()).revision, afterRefresh.revision);

  const reviewed = await getPreview();
  assert.equal((await adminRoute.POST(request({ action: "publish", ...args, review: reviewed.review }))).status, 200);
  assert.deepEqual(invalidatedTags, ["public-crowd-forecast", "public-crowd-forecast"]);
  assert.deepEqual(invalidatedPaths.slice(-2), ["/crowd-forecast", "/api/crowd-forecast"]);
  const result = await (await publicRead()).json();
  assert.deepEqual(result.months, [currentMonth, nextMonth]);
  assert.equal(result.days.find((day: { date: string }) => day.date === nextMonthFirst).opening, "12:00");
  assert.match(JSON.stringify(result), /公開する調整理由/);
  assert.equal(result.days.find((day: { date: string }) => day.date === privateDate).level, "busy");
  assert.doesNotMatch(JSON.stringify(result), /score|factor|basic|SECRET_INTERNAL|SECRET_PRIVATE_REASON|draft|review/);
  const published = (await repository.readForecast()).state;
  assert.deepEqual(published.days[today], afterRefresh.state.days[today]);
  assert.equal(published.publishedMonths[currentMonth], null);
  assert.equal(published.history[0].month, nextMonth);

  const refresh = mock.method(globalThis, "fetch", async () => {
    throw new Error("Use bundled holidays and cached weather");
  });
  try {
    // Simulate the next available run while keeping the fixture on the same date.
    await db.exec("update public.crowd_forecast_state set last_attempt_day = null");
    await repository.updateForecast();
    assert.match(await (await publicRead()).text(), /公開する調整理由/);
  } finally {
    refresh.mock.restore();
  }
});
test("当月の過去日でも公開設定だけを切り替え、混雑度とほかのトピックスを保持する", async () => {
  const at = new Date("2026-12-16T10:00:00+09:00");
  const month = "2026-12", date = "2026-12-12";
  const state = emptyState();
  const reason = "既存の調整理由";
  state.config.overrides = [{ date, points: 0, level: "busy", weather: "", reason, note: "" }];
  const input: DayInput = {
    date, status: "open", opening: "10:00", closing: "17:00",
    schedule: "published", fan: "published", slots: 0, rooms: [],
    baselineDensities: [], birthdays: [{ id: "fixture", name: "テスト" }],
  };
  const original = calculate(input, state.config, state.holidays, null, at);
  delete original.publicAdjustmentReason;
  state.days[date] = original;
  await client.rpc("crowd_forecast_write", { p_revision: 0, p_payload: state, p_token: null });
  const readDay = async () => (await repository.readPublicForecast(at)).days.find((day) => day.date === date);
  assert.deepEqual((await readDay())?.topics, ["テストのお誕生日", reason]);

  const config = structuredClone(state.config);
  config.overrides[0].publishReason = false;
  const preview = await repository.previewConfig(config, 1, month, at);
  assert.deepEqual(preview.days.find((day) => day.input.date === date)?.topics, ["テストのお誕生日"]);
  assert.ok((await readDay())?.topics.includes(reason));
  await repository.publishMonth(config, 1, month, preview.review, at);
  const hidden = await readDay();
  assert.equal(hidden?.level, original.level);
  assert.deepEqual(hidden?.topics, ["テストのお誕生日"]);
  assert.equal(hidden?.updatedAt, original.updatedAt);

  config.overrides[0].publishReason = true;
  await reviewAndPublish(config, 2, month, at);
  assert.deepEqual((await readDay())?.topics, original.topics);
});

test("保存済みの当日調整も再保存で公開へ反映し、変更・削除後も定期更新と通常保存は当日を固定", async () => {
  authorized = true;
  const state = emptyState(),
    yesterday = addDays(today, -1),
    now = new Date();
  const input: DayInput = {
    date: today, status: "open", opening: "10:00", closing: "20:00",
    schedule: "unconfirmed", fan: "unconfirmed", slots: 0, rooms: [],
    baselineDensities: [], birthdays: [],
  };
  const weather: Weather = {
    date: today, kind: "cloud", text: "くもり", region: "大分県 中部", station: "大分",
    high: 29, low: 19, rain: [], dailyRain: null,
    issuedAt: now.toISOString(), fetchedAt: now.toISOString(),
    validUntil: new Date(now.getTime() + 86400000).toISOString(),
    sourceUrl: "https://example.test/weather",
  };
  state.days[today] = calculate(input, state.config, state.holidays, weather, now);
  state.days[yesterday] = calculate({ ...input, date: yesterday }, state.config, state.holidays, null, now);
  const original = structuredClone(state.days);
  // Reproduce the incident: config saved successfully, but today's snapshot still lacks the adjustment.
  state.config.overrides = [{
    date: today, points: 5, level: "", weather: "", reason: "運動会振替休日", note: "SECRET_TODAY",
  }];
  await client.rpc("crowd_forecast_write", { p_revision: 0, p_payload: state, p_token: null });
  const config = structuredClone(state.config);
  const restore = mock.method(globalThis, "fetch", async () => {
    external++;
    throw new Error("Unexpected network");
  });
  try {
    const previewResponse = await adminRoute.POST(request({ action: "preview", config, revision: 1, month: currentMonth }));
    assert.equal(previewResponse.status, 200);
    const preview = await previewResponse.json();
    const previewToday = preview.days.find((day: { input: DayInput }) => day.input.date === today);
    assert.equal(previewToday.breakdown.manual, 5);
    assert.equal(previewToday.score, original[today].score! + 5);
    assert.deepEqual(previewToday.weather, weather);
    assert.equal((await repository.readForecast()).revision, 1);
    assert.deepEqual((await repository.readForecast()).state.days[today], original[today]);

    assert.equal((await adminRoute.POST(request({ action: "publish", config, revision: 1, month: currentMonth, review: preview.review }))).status, 200);
    const saved = (await repository.readForecast()).state;
    assert.deepEqual({ ...saved.days[today], updatedAt: null }, { ...previewToday, updatedAt: null });
    assert.deepEqual(saved.days[yesterday], original[yesterday]);
    for (const query of ["", `?date=${today}`]) {
      const response = await publicRoute.GET(new Request(`https://local.test/api/crowd-forecast${query}`));
      const text = await response.text();
      assert.match(text, /運動会振替休日/);
      assert.doesNotMatch(text, /SECRET_TODAY|score|breakdown|factor/);
    }

    config.overrides[0].level = "veryBusy";
    config.overrides[0].reason = "当日の調整変更";
    await reviewAndPublish(config, 2, currentMonth);
    assert.equal((await repository.readForecast()).state.days[today].level, "veryBusy");
    config.overrides = [];
    await reviewAndPublish(config, 3, currentMonth);
    const removed = (await repository.readForecast()).state;
    assert.equal(removed.days[today].breakdown.manual, 0);
    assert.equal(removed.days[today].score, original[today].score);
    assert.ok(!removed.days[today].topics.includes("当日の調整変更"));

    config.weekday.beforeHoliday = 80;
    config.weekday.afterHoliday = 80;
    config.weekday.normal = 80;
    await reviewAndPublish(config, 4, currentMonth);
    assert.deepEqual((await repository.readForecast()).state.days[today], removed.days[today]);
    assert.equal(external, 0);
    restore.mock.restore();
    const refreshFetch = mock.method(globalThis, "fetch", async () => { throw new Error("Keep saved weather and holidays"); });
    try {
      await repository.updateForecast();
      const updated = (await repository.readForecast()).state;
      assert.deepEqual(updated.days[today], removed.days[today]);
      assert.deepEqual(updated.days[yesterday], original[yesterday]);
    } finally {
      refreshFetch.mock.restore();
    }
  } finally {
    restore.mock.restore();
  }
});

test("古いrevisionでの設定保存は競合を通知し、公開結果を上書きしない", async () => {
  authorized = true;
  await repository.saveDraft(DEFAULT_CONFIG, 0);
  assert.equal(
    (
      await adminRoute.POST(
        request({ action: "saveDraft", config: DEFAULT_CONFIG, revision: 0 }),
      )
    ).status,
    400,
  );
  assert.equal((await repository.readForecast()).revision, 1);
  assert.deepEqual(invalidatedTags, []);
});
test("同時ジョブでも1日1回、同じURLを再取得しない", async () => {
  const published = emptyState();
  published.publishedMonths = { [currentMonth]: null, [tomorrow.slice(0, 7)]: null };
  await client.rpc("crowd_forecast_write", { p_revision: 0, p_payload: published, p_token: null });
  assert.equal((await repository.readPublicForecast()).days.length, 0);
  const short = readFileSync(resolve(__dirname, "fixtures/short.xml"), "utf8"),
    weekly = readFileSync(resolve(__dirname, "fixtures/weekly.xml"), "utf8");
  const feed = `<feed>${["VPFD51", "VPFW50"].map((t) => `<entry><id>https://www.data.jma.go.jp/developer/xml/data/20261018000000_0_${t}_440000.xml</id><updated>2026-10-18T00:00:00Z</updated></entry>`).join("")}</feed>`;
  const restore = mock.method(globalThis, "fetch", async (url: unknown) => {
    if (String(url).includes("cao.go.jp"))
      throw new Error("Use bundled holiday dates");
    external++;
    return new Response(
      String(url).includes("feed/")
        ? feed
        : String(url).includes("VPFD51")
          ? short
          : weekly,
    );
  });
  const result = await Promise.all([
    repository.updateForecast(),
    repository.updateForecast(),
  ]);
  assert.equal(result.filter((r) => r.skipped).length, 1);
  assert.equal(external, 3);
  assert.deepEqual(invalidatedTags, ["public-crowd-forecast"]);
  assert.deepEqual(invalidatedPaths, ["/crowd-forecast", "/api/crowd-forecast"]);
  assert.ok((await repository.readPublicForecast()).days.some((day) => day.date === tomorrow), "weather refresh must replace the already-warmed public cache");
  assert.equal((await repository.updateForecast()).skipped, true);
  assert.equal(external, 3);
  const state = await repository.readForecast();
  assert.ok(state.state.days[tomorrow]);
  assert.equal(state.state.days[today], undefined);
  restore.mock.restore();
});
test("anon/authenticatedはテーブル・更新RPCのいずれにもアクセスできない", async () => {
  await db.exec("reset role;set role anon;");
  await assert.rejects(
    db.query("select * from public.crowd_forecast_state"),
    /permission denied/,
  );
  await assert.rejects(
    db.query(
      "select * from public.crowd_forecast_claim(current_date,gen_random_uuid())",
    ),
    /permission denied/,
  );
  await db.exec("reset role;set role authenticated;");
  await assert.rejects(
    db.query("select * from public.crowd_forecast_write(0,'{}',null)"),
    /permission denied/,
  );
});
test("更新リース中は通常保存できず、誤ったトークン・古いrevisionも拒否", async () => {
  const token = "00000000-0000-4000-8000-000000000001";
  const claim = await client.rpc("crowd_forecast_claim", {
    p_day: today,
    p_token: token,
  });
  assert.equal(claim.data.length, 1);
  const revision = Number(claim.data[0].revision),
    s = emptyState();
  const save = await client.rpc("crowd_forecast_write", {
    p_revision: revision,
    p_payload: s,
    p_token: null,
  });
  assert.equal(save.data.length, 0);
  assert.equal(
    (
      await client.rpc("crowd_forecast_write", {
        p_revision: revision - 1,
        p_payload: s,
        p_token: token,
      })
    ).data.length,
    0,
  );
  assert.equal(
    (
      await client.rpc("crowd_forecast_write", {
        p_revision: revision,
        p_payload: s,
        p_token: token,
      })
    ).data.length,
    1,
  );
});
