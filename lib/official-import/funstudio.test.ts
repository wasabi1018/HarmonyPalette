import assert from "node:assert/strict";
import test from "node:test";
import {
  canonicalCharacters,
  normalizeCharacterNamesInText,
} from "@/lib/official-import/character-name-normalizer";
import { buildFanStudioExternalKey, discoverFanStudioImages } from "@/lib/official-import/funstudio";
import { buildExternalKey } from "@/lib/official-import/utils";

function names(value: string) {
  return canonicalCharacters(value).map((character) => character.name);
}

test("ファンスタジオの識別キーはキャラクター変更で変わらない", () => {
  const stableKey = buildFanStudioExternalKey("2026-08-17", "ファンスタジオ101号室", "11:00");
  assert.equal(stableKey, buildExternalKey(["2026-08-17", "ファンスタジオ101号室", "11:00"]));
  assert.notEqual(stableKey, buildExternalKey(["2026-08-17", "ファンスタジオ101号室", "11:00", "クロミ"]));
  assert.notEqual(stableKey, buildExternalKey(["2026-08-17", "ファンスタジオ101号室", "11:00", "あひるのペックル"]));
});

test("公開リンクから従来の月日と年付きの日付を読み取り、同じ部屋と日付は年付きを優先する", () => {
  const html = `
    <a href="#statusPupg1231">12/31</a>
    <a href="#statusPupg270101">1/1</a>
    <a href="#statusPupg0101">1/1</a>
    <a href="#statusPups260101">1/1</a>
    <a href="#statusPupp270101">1/1</a>
    <!-- <a href="#statusPups270101">1/1</a> -->
    <div id="statusPupg1231"><img src="images/time/g1231.jpg"></div>
    <div id="statusPupg0101"><img src="images/time/g0101.jpg"></div>
    <div id="statusPupg270101"><div class="photo"><img src="images/time/g270101.jpg"></div></div>
    <div id="statusPups260101"><img src="images/time/s260101.jpg"></div>
    <div id="statusPupp270101"><img src="images/time/p270101.jpg"></div>
    <div id="statusPups270101"><img src="images/time/s270101.jpg"></div>
  `;
  const dates = ["2026-12-31", "2027-01-01"];
  const base = "https://www.harmonyland.jp/sp/funstudio/images/time/";

  assert.deepEqual(discoverFanStudioImages(html, dates), [
    { date: "2026-12-31", prefix: "g", url: base + "g1231.jpg" },
    { date: "2027-01-01", prefix: "g", url: base + "g270101.jpg" },
    { date: "2027-01-01", prefix: "p", url: base + "p270101.jpg" },
  ]);
});

test("マイスウィートピアノの表記揺れを正規化する", () => {
  assert.deepEqual(names("マイスウィートピアノ"), ["マイスウィートピアノ"]);
  assert.deepEqual(names("マイスイートピア"), ["マイスウィートピアノ"]);
});

test("バッドばつ丸の余分な文字を正規化する", () => {
  assert.deepEqual(names("バッドばつ丸"), ["バッドばつ丸"]);
  assert.deepEqual(names("バッドばぱつ丸"), ["バッドばつ丸"]);
});

test("シナモロールのお友だちを含む組み合わせを個別に取り込む", () => {
  assert.deepEqual(
    names("みるく・シフォン・カプチーノ・エスプレッソ"),
    ["みるく", "シフォン", "カプチーノ", "エスプレッソ"],
  );
  assert.deepEqual(names("モカ・シフォン・みるく"), ["モカ", "シフォン", "みるく"]);
});

test("ルビーの濁点誤認識を正規化する", () => {
  assert.deepEqual(names("ルビー"), ["ルビー"]);
  assert.deepEqual(names("ルピー"), ["ルビー"]);
});

test("ぼんぼんりぼんの濁点と重複の誤認識を正規化する", () => {
  assert.deepEqual(names("ぼんぼんりぼん"), ["ぼんぼんりぼん"]);
  assert.deepEqual(names("ぼんほんりほん"), ["ぼんぼんりぼん"]);
  assert.deepEqual(names("ぼんぼんりほぼん"), ["ぼんぼんりぼん"]);
});

test("複数の既知キャラクターを表示順のまま返す", () => {
  assert.deepEqual(
    names("マイメロディ・クロミ・マイスイートピアノ"),
    ["マイメロディ", "クロミ", "マイスウィートピアノ"],
  );
});

test("PDFの出演者行から既知キャラクターだけを抽出する", () => {
  assert.deepEqual(
    canonicalCharacters(
      "出演: マイスイートピア・ルピー・バッドばぱつ丸 ※キャラクターと並んでの撮影はできません。",
      { preserveUnknown: false },
    ).map((character) => character.name),
    ["マイスウィートピアノ", "ルビー", "バッドばつ丸"],
  );
});

test("予定名に含まれる誤認識も正規化する", () => {
  assert.equal(
    normalizeCharacterNamesInText("マイスイートピアとルピーのグリーティング"),
    "マイスウィートピアノとルビーのグリーティング",
  );
});

test("未登録名の取り込み互換性を維持する", () => {
  assert.deepEqual(names("ニャニィ・ニュニェニョン"), ["ニャニィ", "ニュニェニョン"]);
});
