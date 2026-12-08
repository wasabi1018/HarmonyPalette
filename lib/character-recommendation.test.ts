import assert from "node:assert/strict";
import test from "node:test";
import type { Character } from "@/data/types";
import {
  buildCharacterRecommendationDmText,
  buildCharacterRecommendationPostText,
  buildCharacterRecommendations,
  groupRecommendationRankingDays,
  groupRecommendationTitles,
  recommendationRank,
} from "@/lib/character-recommendation";
import type { ScheduleEntry } from "@/lib/schedule-store";
import { siteUrl } from "@/lib/site-config";

function character(overrides: Partial<Character> = {}): Character {
  return {
    id: "cinnamon",
    slug: "cinnamon",
    name: "シナモン",
    nameKana: "しなもん",
    image: "",
    description: "",
    officialUrl: "",
    isFanStudioRegular: false,
    themeColor: "#68acd3",
    birthdayMonth: null,
    birthdayDay: null,
    ...overrides,
  };
}

function entry(id: string, date: string, overrides: Partial<ScheduleEntry> = {}): ScheduleEntry {
  return {
    id,
    kind: "greeting",
    title: "グリーティング",
    date,
    startTime: "10:00",
    characterIds: ["cinnamon"],
    characterNames: ["シナモン"],
    scheduleType: "グリーティング",
    location: "プラザ",
    description: "",
    officialUrl: "",
    sourceName: "テスト",
    updatedAt: "2026-08-26T00:00:00.000Z",
    status: "upcoming",
    isSample: false,
    ...overrides,
  };
}

test("対象月の登場予定を日別のイベント数と総件数で集計する", () => {
  const result = buildCharacterRecommendations("2026-09", character(), [
    entry("one", "2026-09-03"),
    entry("two", "2026-09-02", { startTime: "11:00" }),
    entry("three", "2026-09-02", { startTime: "14:00" }),
    entry("outside", "2026-10-01"),
    entry("other", "2026-09-01", { characterIds: ["other"], characterNames: ["別キャラ"] }),
  ]);

  assert.deepEqual(result.map((day) => [day.date, day.eventCount, day.count]), [
    ["2026-09-02", 1, 2],
    ["2026-09-03", 1, 1],
  ]);
});

test("期間予定を各日に展開し、休園日と重複予定を除外する", () => {
  const repeated = entry("range", "2026-09-01", { endDate: "2026-09-03" });
  const duplicate = { ...repeated };
  const result = buildCharacterRecommendations(
    "2026-09",
    character(),
    [repeated, duplicate],
    new Set(["2026-09-02"]),
  );

  assert.deepEqual(result.map((day) => [day.date, day.count]), [
    ["2026-09-01", 1],
    ["2026-09-03", 1],
  ]);
});

test("毎日会えるキャラクターは休園日以外にファンスタジオを1件加える", () => {
  const result = buildCharacterRecommendations(
    "2026-09",
    character({ isFanStudioRegular: true }),
    [entry("extra", "2026-09-03")],
    new Set(["2026-09-02"]),
  );

  assert.equal(result.find((day) => day.date === "2026-09-03")?.count, 2);
  assert.equal(result.some((day) => day.date === "2026-09-02"), false);
  assert.equal(result.find((day) => day.date === "2026-09-01")?.appearances[0].isRegularFanStudio, true);
});

test("毎日会えるキャラクターに明示的なファンスタジオ予定がある日は補完分を加算しない", () => {
  const result = buildCharacterRecommendations(
    "2026-09",
    character({ isFanStudioRegular: true }),
    [entry("fan-studio", "2026-09-03", {
      title: "シナモロール ファンスタジオグリーティング",
      scheduleType: "ファンスタジオグリーティング",
      location: "ファンスタジオ101号室",
    })],
  );
  const targetDay = result.find((day) => day.date === "2026-09-03");

  assert.equal(targetDay?.count, 1);
  assert.deepEqual(groupRecommendationTitles(targetDay?.appearances ?? []), [
    { title: "ファンスタジオ", count: 1 },
  ]);
});

test("同数の日は同順位として扱う", () => {
  const days = buildCharacterRecommendations("2026-09", character(), [
    entry("one", "2026-09-01"),
    entry("two", "2026-09-02"),
    entry("three", "2026-09-03"),
    entry("four", "2026-09-03", { startTime: "14:00" }),
  ]);

  assert.deepEqual(days.map((_, index) => recommendationRank(days, index)), [1, 2, 2]);
});

test("イベント種類数を優先し、次に総件数で順位付けする", () => {
  const days = buildCharacterRecommendations("2026-09", character(), [
    entry("a-one", "2026-09-01", { title: "Event A", startTime: "10:00" }),
    entry("a-two", "2026-09-01", { title: "Event B", startTime: "11:00" }),
    entry("a-three", "2026-09-01", { title: "Event C", startTime: "12:00" }),
    entry("b-one", "2026-09-02", { title: "Event A", startTime: "10:00" }),
    entry("b-two", "2026-09-02", { title: "Event A", startTime: "11:00" }),
    entry("b-three", "2026-09-02", { title: "Event A", startTime: "12:00" }),
    entry("b-four", "2026-09-02", { title: "Event B", startTime: "13:00" }),
    entry("b-five", "2026-09-02", { title: "Event B", startTime: "14:00" }),
    entry("c-one", "2026-09-03", { title: "Event A", startTime: "10:00" }),
    entry("c-two", "2026-09-03", { title: "Event A", startTime: "11:00" }),
    entry("c-three", "2026-09-03", { title: "Event B", startTime: "12:00" }),
    entry("c-four", "2026-09-03", { title: "Event B", startTime: "13:00" }),
  ]);

  assert.deepEqual(days.map((day) => [day.date, day.eventCount, day.count]), [
    ["2026-09-01", 3, 3],
    ["2026-09-02", 2, 5],
    ["2026-09-03", 2, 4],
  ]);
  assert.deepEqual(days.map((_, index) => recommendationRank(days, index)), [1, 2, 3]);
});

test("同順位でイベント内容と件数が同じ日を1つの表示グループにまとめる", () => {
  const days = buildCharacterRecommendations("2026-09", character(), [
    entry("a-one", "2026-09-01", { title: "Event A", startTime: "10:00" }),
    entry("a-two", "2026-09-01", { title: "Event A", startTime: "11:00" }),
    entry("a-three", "2026-09-01", { title: "Event B", startTime: "12:00" }),
    entry("b-one", "2026-09-02", { title: "Event A", startTime: "10:00" }),
    entry("b-two", "2026-09-02", { title: "Event A", startTime: "11:00" }),
    entry("b-three", "2026-09-02", { title: "Event B", startTime: "12:00" }),
    entry("c-one", "2026-09-03", { title: "Event A", startTime: "10:00" }),
    entry("c-two", "2026-09-03", { title: "Event B", startTime: "11:00" }),
    entry("c-three", "2026-09-03", { title: "Event B", startTime: "12:00" }),
  ]);

  const groups = groupRecommendationRankingDays(days);

  assert.deepEqual(groups.map((group) => ({
    rank: group.rank,
    dates: group.days.map((day) => day.date),
  })), [
    { rank: 1, dates: ["2026-09-01", "2026-09-02"] },
    { rank: 1, dates: ["2026-09-03"] },
  ]);
});

test("同じタイトルの予定を出現順のまま件数へまとめる", () => {
  const days = buildCharacterRecommendations("2026-09", character(), [
    entry("one", "2026-09-12", { title: "お出迎えグリーティング", startTime: "10:00" }),
    entry("two", "2026-09-12", { title: "ハイタッチグリーティング", startTime: "12:00" }),
    entry("three", "2026-09-12", { title: "お出迎えグリーティング", startTime: "15:00" }),
  ]);

  assert.deepEqual(groupRecommendationTitles(days[0].appearances), [
    { title: "お出迎えグリーティング", count: 2 },
    { title: "ハイタッチグリーティング", count: 1 },
  ]);
});

test("キャラクター名付きのファンスタジオ予定をファンスタジオへ統合する", () => {
  assert.deepEqual(groupRecommendationTitles([
    {
      key: "regular",
      time: "毎日",
      title: "ファンスタジオ",
      location: "ファンスタジオ",
      isRegularFanStudio: true,
    },
    {
      key: "cinnamon",
      time: "10:00",
      title: "シナモロール ファンスタジオグリーティング",
      location: "ファンスタジオ101号室",
      isRegularFanStudio: false,
    },
    {
      key: "melody",
      time: "11:00",
      title: "マイメロディ　ファンスタジオグリーティング",
      location: "ファンスタジオ102号室",
      isRegularFanStudio: false,
    },
  ]), [
    { title: "ファンスタジオ", count: 3 },
  ]);
});

test("DM文章は指定の案内文と対象月・キャラクターで絞り込んだURLを含む", () => {
  assert.equal(
    buildCharacterRecommendationDmText("2026-12", "マイメロディ"),
    `ランキング以外のマイメロのスケジュールは\nこちらから確認できます🩷\n${siteUrl("/schedule")}?from=2026-12-01&to=2026-12-31&character=マイメロディ`,
  );
});

test("別のキャラクター名を使い、うるう年の2月末日とURL内の記号を扱う", () => {
  const name = "キキ&ララ + #";
  const [line, , link] = buildCharacterRecommendationDmText("2028-02", name).split("\n");
  const url = new URL(link);

  assert.equal(line, `ランキング以外の${name}のスケジュールは`);
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    from: "2028-02-01",
    to: "2028-02-29",
    character: name,
  });
});

test("投稿文に対象月・キャラ・おすすめ日の予定とフォロー・コメントの案内を反映する", () => {
  const melody = character({ id: "melody", name: "マイメロディ" });
  const days = buildCharacterRecommendations("2026-11", melody, [
    ...Array.from({ length: 7 }, (_, index) => entry(`greeting-${index}`, "2026-11-22", {
      title: "マイメログリーティング", startTime: `${10 + index}:00`, characterIds: ["melody"], characterNames: ["マイメロディ"],
    })),
    entry("parade", "2026-11-22", { title: "パレードパラレル スターライトver.", characterIds: ["melody"], characterNames: ["マイメロディ"] }),
  ]);
  const message = buildCharacterRecommendationPostText({
    month: "2026-11", characterName: melody.name, days,
  });

  assert.ok(message.startsWith("11月、マイメロディ好きが行くならこの日！🩷"));
  assert.ok(message.includes("11/22(日)は…"));
  assert.ok(message.includes("マイメログリーティングが7回！"));
  assert.ok(message.includes("パレードパラレル スターライトver.が1回！"));
  assert.ok(message.includes("① このアカウントをフォロー\n② この動画に「マイメロディ」とコメント💬"));
  assert.ok(message.includes("マイメロディの11月のランキングをDMで送ります"));
  assert.ok(message.includes("#マイメロディ"));
  assert.ok(message.includes("来園前に公式情報をご確認ください。"));
  assert.doesNotMatch(message, /通常|花火|イルミネーション|https?:/);
});

test("投稿文の紹介は画像の先頭グループと一致し、同順位でも内容が異なる日を混在させない", () => {
  const days = buildCharacterRecommendations("2026-09", character(), [
    entry("one", "2026-09-21", { title: "グリーティング" }),
    entry("two", "2026-09-22", { title: "別イベント" }),
    entry("three", "2026-09-23", { title: "グリーティング" }),
  ]);
  const message = buildCharacterRecommendationPostText({ month: "2026-09", characterName: "シナモン", days });

  assert.ok(message.includes("9/21(月)・9/23(水)は…"));
  assert.ok(message.includes("グリーティングが1回！"));
  assert.doesNotMatch(message, /9\/22|別イベント/);
});

test("補完のファンスタジオは投稿文で回数を断定せず、同じ内容のおすすめ日をまとめる", () => {
  const days = buildCharacterRecommendations("2026-09", character({ isFanStudioRegular: true }), []);
  const message = buildCharacterRecommendationPostText({ month: "2026-09", characterName: "シナモン", days });

  assert.ok(message.includes("9/1(火)・9/2(水)・9/3(木)・ほか27日は…"));
  assert.ok(message.includes("ファンスタジオで会える予定"));
  assert.doesNotMatch(message, /ファンスタジオが1回/);
});

test("登場予定やキャラクターがない場合は投稿文のランキング受取案内を作成しない", () => {
  assert.equal(buildCharacterRecommendationPostText({ month: "2026-11", characterName: "マイメロディ", days: [] }), "対象月に掲載中の登場予定がありません。");
  const days = buildCharacterRecommendations("2026-09", character(), [entry("one", "2026-09-01")]);
  assert.equal(buildCharacterRecommendationPostText({ month: "2026-09", characterName: "", days }), "対象月に掲載中の登場予定がありません。");
});
