"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CircleAlert, Eye, RefreshCw, Save, Upload } from "lucide-react";
import {
  LEVEL_LABELS,
  type ForecastConfig,
  type ForecastState,
  type SavedDay,
  type WeatherKind,
} from "@/lib/crowd-forecast/types";
import { formatForecastTime } from "@/components/crowd-forecast/weather";
import { japanDay, monthRange } from "@/lib/crowd-forecast/date";
import { displayedScore } from "@/lib/crowd-forecast/score";
import { CrowdDailyAdjustments } from "@/components/admin/crowd-daily-adjustments";
import { CrowdForecastPeriods } from "@/components/admin/crowd-forecast-periods";
import {
  expandDailyAdjustments,
  groupDailyAdjustments,
  type DailyAdjustment,
} from "@/lib/crowd-forecast/daily-adjustments";

type Character = {
  id: string;
  name: string;
  birthdayMonth: number | null;
  birthdayDay: number | null;
};
type ResponseData = {
  state: ForecastState;
  revision: number;
  characters: Character[];
  lastAttempt: string | null;
  running: boolean;
};
const field =
  "min-h-10 w-full rounded-lg border border-ink/15 bg-white px-3 py-2 text-sm outline-none focus:border-pink focus:ring-1 focus:ring-pink disabled:opacity-50";
const button =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-pink/25 bg-white px-4 py-2 text-xs font-bold text-pink disabled:opacity-40";
const card = "rounded-2xl border border-pink/15 bg-white p-4 sm:p-5";
const weatherLabels: Record<WeatherKind, string> = {
  clear: "晴れ",
  cloud: "くもり",
  occasionalRain: "一時・時々雨",
  mixedRain: "晴雨混在",
  rain: "雨中心",
  heavyRain: "長時間の大雨（手動判断）",
};
const tabs = [
  "基本・天気",
  "誕生日",
  "期間・公開状況",
  "日別調整",
  "プレビュー・履歴",
];
type Preview = { month: string; configKey: string; days: SavedDay[]; review: string };
async function api(action: string, data: object = {}) {
  const r = await fetch("/api/admin/crowd-forecast", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...data }),
  });
  const body = await r.json();
  if (!r.ok) throw new Error(body.error || "更新に失敗しました。");
  return body;
}
function NumberField({
  label,
  value,
  set,
  min = 0,
  max = 100,
  step = 1,
}: {
  label: string;
  value: number;
  set: (n: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  return (
    <label className="block text-xs font-bold leading-6 text-ink/65">
      {label}
      <input
        type="number"
        required
        className={field}
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => set(e.currentTarget.valueAsNumber)}
      />
    </label>
  );
}
export function CrowdForecastSettings() {
  const [dailyAdjustments, setDailyAdjustments] = useState<DailyAdjustment[]>([]);
  const [data, setData] = useState<ResponseData | null>(null),
    [config, setConfig] = useState<ForecastConfig | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [tab, setTab] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [previewMonth, setPreviewMonth] = useState(() =>
    japanDay().slice(0, 7),
  );
  const load = useCallback(async (signal?: AbortSignal, keepEdits = false) => {
    try {
      const r = await fetch("/api/admin/crowd-forecast", {
        cache: "no-store",
        signal,
      });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error || "設定を読み込めませんでした。");
      setData(body);
      if (!keepEdits) {
        const editableConfig = body.state.draft?.config ?? body.state.config;
        setConfig(editableConfig);
        setDailyAdjustments(groupDailyAdjustments(editableConfig.overrides));
      }
      setPreview(null);
      setError("");
    } catch (e) {
      if (e instanceof Error && e.name !== "AbortError") setError(e.message);
    }
  }, []);
  useEffect(() => {
    const c = new AbortController();
    void load(c.signal);
    return () => c.abort();
  }, [load]);
  function update(change: (c: ForecastConfig) => void) {
    if (!config) return;
    const next = structuredClone(config);
    change(next);
    setConfig(next);
    setMessage("");
  }
  async function act(action: "preview" | "saveDraft" | "publish" | "refresh") {
    if (!config || !data) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await api(action, {
        config,
        revision: data.revision,
        month: selectedMonth,
        review: preview?.review,
      });
      if (action === "preview") {
        setPreview({
          month: selectedMonth,
          configKey: JSON.stringify(config),
          days: response.days,
          review: response.review,
        });
        setTab(4);
        document.getElementById("forecast-month")?.scrollIntoView({ block: "start" });
      } else if (action === "refresh") {
        await load(undefined, true);
        setMessage(
          response.skipped ? response.reason
            : "天気と、公開済みの月の混雑予想を更新しました。",
        );
      } else {
        setData({ ...data, ...response });
        setPreview(null);
        setMessage(
          action === "saveDraft" ? "下書きを保存しました。"
            : `${selectedMonth}の混雑予想を公開しました。`,
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "更新に失敗しました。");
    } finally {
      setBusy(false);
    }
  }
  if (!data || !config)
    return (
      <div className={card}>
        {error ? (
          <>
            <p role="alert" className="text-sm leading-7 text-red-700">
              {error}
            </p>
            <button className={`${button} mt-4`} onClick={() => void load()}>
              再読み込み
            </button>
          </>
        ) : (
          <p className="text-sm text-ink/60">設定を読み込んでいます…</p>
        )}
      </div>
    );
  const numericGroups = [
    {
      title: "曜日の基準点",
      key: "weekday" as const,
      labels: {
        normal: "通常の平日",
        beforeHoliday: "土日祝の直前の平日",
        afterHoliday: "土日祝の直後の平日",
        saturday: "土曜日",
        sunday: "日曜日",
        holiday: "祝日・振替休日",
      },
    },
    {
      title: "連休の加点",
      key: "holiday" as const,
      labels: {
        three: "3連休",
        four: "4連休",
        five: "5連休",
        six: "6連休以上",
        edgeReduction: "初日・最終日の減点",
        cap: "連休・学校休暇の合計上限",
      },
    },
    {
      title: "営業時間の加点",
      key: "hours" as const,
      labels: {
        eight: "8時間以上・9時間未満",
        nine: "9時間以上・10時間未満",
        ten: "10時間以上・11時間未満",
        eleven: "11時間以上",
      },
    },
    {
      title: "イベントの加点",
      key: "event" as const,
      labels: {
        boundary: "開始日・終了日",
        weekend: "初週・最終週の土日",
        cap: "イベント加点の上限",
      },
    },
    {
      title: "混雑レベルの境界（以上）",
      key: "thresholds" as const,
      labels: {
        normal: "普通",
        moderate: "やや混雑",
        busy: "混雑",
        veryBusy: "大混雑",
      },
    },
  ];
  const [currentMonth, nextMonth] = monthRange(japanDay(), 2);
  const availableMonths = [
    ...new Set([
      currentMonth,
      nextMonth,
      ...Object.keys(data.state.days).map((date) => date.slice(0, 7)),
    ]),
  ]
    .filter((month) => month <= nextMonth)
    .sort()
    .reverse();
  const selectedMonth = availableMonths.includes(previewMonth)
    ? previewMonth
    : currentMonth;
  const monthPreview = preview?.month === selectedMonth ? preview : null;
  const published = Object.hasOwn(data.state.publishedMonths ?? {}, selectedMonth);
  const publishedConfig = data.state.publishedMonths?.[selectedMonth] ?? data.state.config;
  const past = selectedMonth < currentMonth;
  const previewDays = monthPreview?.days ?? (published || past
    ? Object.values(data.state.days)
        .filter((day) => day.input.date.startsWith(selectedMonth))
        .sort((a, b) => a.input.date.localeCompare(b.input.date))
    : []);
  const fresh = monthPreview?.configKey === JSON.stringify(config);
  return (
    <div className="space-y-5">
      <div
        className={`${card} flex flex-wrap items-center justify-between gap-4`}
      >
        <div className="text-xs leading-6 text-ink/60">
          <p>最終公開更新：{formatForecastTime(data.state.updatedAt)}</p>
          <p>
            天気取得日：{data.lastAttempt || "未取得"} ／
            毎日19時ごろ、公開済みの翌日以降を更新
          </p>
          <p>祝日データ：{data.state.holidayThrough}年まで（内閣府）</p>
        </div>
        <Link href="/crowd-forecast" target="_blank" className={button}>
          公開ページを見る
        </Link>
      </div>
      {data.state.error && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-6 text-amber-900">
          {data.state.error}
        </p>
      )}
      <div id="forecast-month" className={`${card} scroll-mt-24 flex flex-wrap items-end gap-3`}>
        <label className="block w-full max-w-xs text-xs text-ink/65">
          対象月
          <select
            className={`${field} mt-1`}
            value={selectedMonth}
            disabled={busy}
            onChange={(e) => {
              setPreviewMonth(e.target.value);
              setPreview(null);
              setError("");
              setMessage("");
            }}
          >
            {availableMonths.map((month) => <option key={month}>{month}</option>)}
          </select>
        </label>
        <span className="pb-2 text-xs font-bold text-ink/65">
          {past ? "公開履歴" : published ? "公開済み" : "未公開"}
        </span>
        {published && JSON.stringify(publishedConfig) !== JSON.stringify(config) && (
          <button
            type="button"
            className={button}
            disabled={busy}
            onClick={() => {
              setConfig(structuredClone(publishedConfig));
              setDailyAdjustments(groupDailyAdjustments(publishedConfig.overrides));
              setPreview(null);
              setMessage("対象月の公開中の設定を入力欄に読み込みました。");
            }}
          >
            公開中の設定を読み込む
          </button>
        )}
      </div>
      <div
        role="tablist"
        aria-label="混雑予想の設定項目"
        className="flex flex-wrap gap-2"
      >
        {tabs.map((t, i) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === i}
            aria-controls={`forecast-panel-${i}`}
            id={`forecast-tab-${i}`}
            tabIndex={tab === i ? 0 : -1}
            onKeyDown={(e) => {
              const n =
                e.key === "ArrowRight"
                  ? (i + 1) % tabs.length
                  : e.key === "ArrowLeft"
                    ? (i + tabs.length - 1) % tabs.length
                    : null;
              if (n !== null) {
                e.preventDefault();
                setTab(n);
                document.getElementById(`forecast-tab-${n}`)?.focus();
              }
            }}
            onClick={() => setTab(i)}
            className={`${button} ${tab === i ? "!bg-pink !text-white" : ""}`}
          >
            {t}
          </button>
        ))}
      </div>
      <fieldset disabled={busy || data.running} className="min-w-0 space-y-5">
        <div
          role="tabpanel"
          id={`forecast-panel-${tab}`}
          aria-labelledby={`forecast-tab-${tab}`}
          className="space-y-5"
        >
          {tab === 0 && (
            <>
              {numericGroups.map((group) => (
                <div className={card} key={group.key}>
                  <h2 className="mb-3 text-sm font-black">{group.title}</h2>
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                    {Object.entries(group.labels).map(([key, label]) => (
                      <NumberField
                        key={key}
                        label={label}
                        value={
                          (config[group.key] as Record<string, number>)[key]
                        }
                        set={(n) =>
                          update((c) => {
                            (c[group.key] as Record<string, number>)[key] = n;
                          })
                        }
                      />
                    ))}
                  </div>
                  {group.key === "weekday" && (
                    <p className="mt-3 text-xs leading-6 text-ink/50">
                      土日祝の直前と直後の基準点をそれぞれ設定できます。通常平日の点数には加算しません。両方に当たる平日は直後の基準点を使います。
                    </p>
                  )}
                  {group.key === "hours" && (
                    <p className="mt-3 text-xs leading-6 text-ink/50">
                      8時間未満は加点なし。該当する1段階のみ適用し、ファンスタ回数の加点と大きい方を使います。
                    </p>
                  )}
                  {group.key === "event" && (
                    <p className="mt-3 text-xs leading-6 text-ink/50">
                      通常の開催期間中は加点しません。同じ日・同じイベントの重複は最大値を使います。
                    </p>
                  )}
                </div>
              ))}
              <div className={card}>
                <h2 className="mb-3 text-sm font-black">
                  ファンスタの比較と表示
                </h2>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                  <NumberField
                    label="高加点になる基準回数の倍率"
                    step={0.1}
                    min={1}
                    max={10}
                    value={config.fan.highRatio}
                    set={(n) =>
                      update((c) => {
                        c.fan.highRatio = n;
                      })
                    }
                  />
                  <NumberField
                    label="基準回数以上の加点"
                    value={config.fan.medium}
                    set={(n) =>
                      update((c) => {
                        c.fan.medium = n;
                      })
                    }
                  />
                  <NumberField
                    label="高加点の点数"
                    value={config.fan.high}
                    set={(n) =>
                      update((c) => {
                        c.fan.high = n;
                      })
                    }
                  />
                  <label className="text-xs font-bold leading-6 text-ink/65">
                    比較基準日
                    <input
                      className={field}
                      type="date"
                      value={config.fan.baselineDate}
                      onChange={(e) =>
                        update((c) => {
                          c.fan.baselineDate = e.target.value;
                        })
                      }
                    />
                  </label>
                  <NumberField
                    label="加点・3部屋表示の基準回数"
                    min={1}
                    max={1000}
                    value={config.fan.baselineSlots}
                    set={(n) =>
                      update((c) => {
                        c.fan.baselineSlots = n;
                      })
                    }
                  />
                </div>
                <p className="mt-3 text-xs leading-6 text-ink/50">
                  ファンスタは補助的な要素とし、初期値は基準回数以上で1点、設定倍率以上で2点です。営業時間の加点と大きい方だけを使います。部屋数自体は加点せず、同室・同時刻の複数キャラクターは1回。3部屋を使用し、回数が基準を超える場合だけ「ファンスタ3部屋」と表示します。
                </p>
              </div>
              <div className={card}>
                <h2 className="mb-3 text-sm font-black">天気の係数</h2>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                  {Object.entries(weatherLabels).map(([key, label]) => (
                    <NumberField
                      key={key}
                      label={label}
                      step={0.01}
                      max={1}
                      value={config.weather[key as WeatherKind]}
                      set={(n) =>
                        update((c) => {
                          c.weather[key as WeatherKind] = n;
                        })
                      }
                    />
                  ))}
                </div>
                <p className="mt-3 text-xs leading-6 text-ink/50">
                  2日先まで全量、3〜6日先は影響を半分にし、7日先以降は補正しません。誕生日も同じ係数です。降水確率だけで大雨と判定しません。
                </p>
              </div>
            </>
          )}
          {tab === 1 && (
            <div className={card}>
              <h2 className="mb-3 text-sm font-black">キャラクターの誕生日</h2>
              <p className="my-3 text-xs leading-6 text-ink/50">
                キャラクターごとに誕生日の加点を設定できます。誕生日はキャラクター台帳を参照します。未評価は暫定0点。複数の誕生日が重なった場合は最大値を使います。
              </p>
              {data.characters.length > 0 ? (
                <ul
                  className="grid max-h-[500px] gap-2 overflow-y-auto pr-1 lg:grid-cols-2"
                  aria-label="キャラクター別の誕生日加点"
                >
                  {data.characters.map((c) => (
                    <li
                      key={c.id}
                      className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-pink/10 bg-[#fffdfd] p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-sm font-bold">{c.name}</p>
                        <p className="mt-1 text-xs text-ink/50">
                          {c.birthdayMonth && c.birthdayDay
                            ? `誕生日：${c.birthdayMonth}/${c.birthdayDay}`
                            : "誕生日未登録"}
                        </p>
                      </div>
                      <label className="block w-40 max-w-[50%] shrink-0 text-xs text-ink/65">
                        誕生日の加点
                        <select
                          className={`${field} mt-1 min-h-11`}
                          aria-label={`${c.name}の誕生日加点`}
                          value={
                            config.birthdays[c.id] ??
                            (c.name === "クロミ" ? 10 : "")
                          }
                          onChange={(e) =>
                            update((v) => {
                              if (e.target.value === "") delete v.birthdays[c.id];
                              else
                                v.birthdays[c.id] = Number(e.target.value) as
                                  0 | 5 | 10;
                            })
                          }
                        >
                          <option value="">未評価（暫定0）</option>
                          {[0, 5, 10].map((n) => (
                            <option key={n} value={n}>
                              {n}点
                            </option>
                          ))}
                        </select>
                      </label>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-xl border border-dashed border-pink/20 p-6 text-center text-xs text-ink/50">
                  登録済みのキャラクターがいません。
                </p>
              )}
              <p className="mt-3 text-xs leading-6 text-ink/50">
                名前・誕生日の登録や変更は
                <Link href="/admin/characters" className="ml-1 font-bold text-pink underline underline-offset-4">
                  キャラクター管理
                </Link>
                で行えます。
              </p>
            </div>
          )}
          {tab === 2 && (
            <CrowdForecastPeriods
              config={config}
              onChange={(change) => update((c) => Object.assign(c, change))}
            />
          )}
          {tab === 3 && (
            <CrowdDailyAdjustments
              initialMonth={past ? currentMonth : selectedMonth}
              groups={dailyAdjustments}
              onChange={(groups) => {
                setDailyAdjustments(groups);
                update((c) => {
                  c.overrides = expandDailyAdjustments(groups);
                });
              }}
            />
          )}
          {tab === 4 && (
            <>
              <div className={card}>
                <h2 className="text-sm font-black">
                  {past
                    ? "過去の予想"
                    : monthPreview
                      ? "公開前のプレビュー"
                      : published ? "現在公開中の予想" : "未公開の予想"}
                </h2>
                {monthPreview && !fresh && (
                  <p className="mt-3 text-xs text-amber-800">
                    設定が変更されています。もう一度プレビューしてください。
                  </p>
                )}
                {!past && !published && !monthPreview ? (
                  <p className="mt-3 text-sm leading-6 text-ink/60">
                    設定を編集し、「プレビュー」でこの月の予想を確認できます。
                  </p>
                ) : <div className="mt-4 max-h-[480px] overflow-auto">
                  <table className="w-full whitespace-nowrap text-left text-xs">
                    <thead className="sticky top-0 border-b border-pink/20 bg-white text-ink/50">
                      <tr>
                        {[
                          "日付",
                          "混雑度",
                          "点数",
                          "曜日",
                          "連休等",
                          "イベント",
                          "営業時間",
                          "ファンスタ",
                          "誕生日",
                          "調整",
                          "天気係数",
                          "丸め前",
                        ].map((t) => (
                          <th key={t} className="px-2 py-3">
                            {t}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {previewDays.map((d) => (
                        <tr
                          key={d.input.date}
                          className="border-b border-pink/10"
                        >
                          <td className="px-2 py-3">{d.input.date}</td>
                          <td className="px-2">
                            {LEVEL_LABELS[d.level]}
                            {d.provisional ? "（基本予想）" : ""}
                          </td>
                          <td className="px-2 font-bold">
                            {displayedScore(d) ?? "—"}
                          </td>
                          {[
                            "weekday",
                            "calendar",
                            "event",
                            "hours",
                            "fan",
                            "birthday",
                            "manual",
                          ].map((k) => (
                            <td key={k} className="px-2">
                              {d.breakdown[k]}
                            </td>
                          ))}
                          <td className="px-2">{d.factor.toFixed(3)}</td>
                          <td className="px-2">{d.raw?.toFixed(1) ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!previewDays.length && (
                    <p className="py-6 text-sm text-ink/50">
                      この月の予想データはありません。
                    </p>
                  )}
                </div>}
                <p className="mt-4 text-xs leading-6 text-ink/50">
                  点数は100点を超えてもそのまま表示します（小数点以下は四捨五入、0点未満は0点）。営業時間とファンスタ加点は大きい方だけ適用します。未公開の予定は反映しない基本予想とし、固定レベル・休園・営業状況未確認の日は点数を表示しません。
                </p>
              </div>
              <div className={card}>
                <h2 className="mb-3 text-sm font-black">設定履歴</h2>
                <p className="mb-3 text-xs leading-6 text-ink/50">
                  履歴の設定も、プレビューしてから対象月に公開できます。
                </p>
                {data.state.history.map((h, i) => (
                  <div
                    key={`${h.at}-${i}`}
                    className="flex items-center justify-between gap-4 border-t border-pink/10 py-3 text-xs"
                  >
                    <span>{h.month && `${h.month} ／ `}{formatForecastTime(h.at)}以前の設定</span>
                    <button
                      className={button}
                      type="button"
                      onClick={() => {
                        setConfig(structuredClone(h.config));
                        setDailyAdjustments(groupDailyAdjustments(h.config.overrides));
                        setPreview(null);
                        setMessage(
                          "履歴の設定を入力欄に戻しました。",
                        );
                      }}
                    >
                      この設定を読み込む
                    </button>
                  </div>
                ))}
              </div>
              <div className={card}>
                <h2 className="mb-2 text-sm font-black">天気取得・初回更新</h2>
                <p className="mb-4 text-xs leading-6 text-ink/50">
                  気象庁からの取得は1日1回です。公開済みの月の翌日以降の予想を更新します。
                </p>
                <button
                  className={button}
                  type="button"
                  onClick={() => void act("refresh")}
                  disabled={data.lastAttempt === japanDay()}
                >
                  <RefreshCw size={15} />
                  本日分の天気取得と更新
                </button>
              </div>
            </>
          )}
        </div>
      </fieldset>
      <div className="sticky bottom-3 z-10 rounded-2xl border border-pink/20 bg-white/95 p-4 shadow-lg backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs leading-6 text-ink/55">
            <p>{past ? "当月または翌月を選ぶと、プレビューと公開ができます。"
              : `${selectedMonth}の予想をプレビューしてから公開できます。`}</p>
            {data.state.draft && <p>下書きの最終保存：{formatForecastTime(data.state.draft.savedAt)}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={button}
              disabled={busy || data.running}
              onClick={() => void act("saveDraft")}
            >
              <Save size={15} />
              下書き保存
            </button>
            <button
              type="button"
              className={button}
              disabled={busy || data.running || past}
              onClick={() => void act("preview")}
            >
              <Eye size={15} />
              プレビュー
            </button>
            <button
              type="button"
              className={`${button} !bg-pink !text-white`}
              disabled={busy || data.running || past || !fresh}
              onClick={() => void act("publish")}
            >
              <Upload size={15} />
              公開
            </button>
          </div>
        </div>
        {error && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
          <p
            className="flex items-start gap-2 text-xs leading-6 text-red-700"
            role="alert"
          >
            <CircleAlert size={16} className="mt-1 shrink-0" />
            {error}
          </p>
          <button type="button" className={button} disabled={busy} onClick={() => void load(undefined, true)}>
            公開状況を再読み込み
          </button>
          </div>
        )}
        {message && (
          <p className="mt-3 text-xs leading-6 text-ink/65" role="status">
            {message}
          </p>
        )}
        {data.running && (
          <p className="mt-3 text-xs text-amber-900">
            定期更新中です。しばらくしてから再読み込みしてください。
          </p>
        )}
      </div>
    </div>
  );
}
