import assert from "node:assert/strict";
import test from "node:test";
import { addDays, addMonths, ctr, deadline, jstMonth, quotePrice, shuffled, type Campaign, type Follower, type Plan } from "./model";
import { reportDates, summarize } from "./schedule";
import { email, externalUrl, month, sameOrigin } from "./input";

const plans: Plan[] = [
  { id: "shop", amounts: { 1: 3300, 3: 9400, 6: 17800, 12: 33000 }, follower_half_yen: null, first_web_amount: null },
  { id: "banner", amounts: { 1: 5500, 3: 15700, 6: 29700, 12: 55000 }, follower_half_yen: null, first_web_amount: null },
  { id: "ig-story", amounts: {}, follower_half_yen: 2, first_web_amount: null },
  { id: "ig-feed", amounts: {}, follower_half_yen: 6, first_web_amount: null },
  { id: "ig-reel", amounts: {}, follower_half_yen: 6, first_web_amount: null },
  { id: "ig-feed-story", amounts: {}, follower_half_yen: 7, first_web_amount: null },
  { id: "ig-reel-story", amounts: {}, follower_half_yen: 7, first_web_amount: null },
  { id: "set-light", amounts: {}, follower_half_yen: 2, first_web_amount: 2200 },
  { id: "set-standard", amounts: {}, follower_half_yen: 6, first_web_amount: 3300 },
  { id: "set-reel", amounts: {}, follower_half_yen: 6, first_web_amount: 3300 },
];
const follower: Follower = { count: 1001, acquired_at: "2026-12-12T04:00:00Z", source: "manual" };
const campaign: Campaign = { id: "one", plan_id: "shop", enabled: true, starts_on: "2026-12-01", ends_on: "2026-12-31", discount: 1100, capacity: 6, new_only: true, first_month_only: true, stackable: false };

test("rounds Instagram prices once in yen and represents unavailable metrics", () => {
  for (const [id, expected] of [["ig-story", 1001], ["ig-feed", 3003], ["ig-reel", 3003], ["ig-feed-story", 3504], ["ig-reel-story", 3504]] as const)
    assert.equal(quotePrice(plans, id, 1, follower)?.total, expected);
  assert.equal(quotePrice(plans, "ig-story", 1, null), null);
  assert.equal(quotePrice(plans, "ig-story", 1, { ...follower, count: 0 })?.total, 0);
});
test("prices Web periods, combined three-month offers and campaign exclusions", () => {
  for (const [id, months, total, discount] of [["shop", 3, 9400, 500], ["shop", 6, 17800, 2000], ["shop", 12, 33000, 6600], ["banner", 3, 15700, 800], ["banner", 6, 29700, 3300], ["banner", 12, 55000, 11000]] as const) {
    const price = quotePrice(plans, id, months, follower)!;
    assert.equal(price.total, total);
    assert.equal(price.discount, discount);
    assert.equal(price.monthlyWeb.reduce((sum, amount) => sum + amount, 0), total);
  }
  for (const [id, month, three, discount] of [["set-light", 3201, 9801, 1100], ["set-standard", 6303, 17303, 2200], ["set-reel", 6303, 17303, 2200]] as const) {
    assert.equal(quotePrice(plans, id, 1, follower)?.total, month);
    const price = quotePrice(plans, id, 3, follower, campaign)!;
    assert.equal(price.total, three);
    assert.equal(price.discount, discount);
    assert.equal(price.standalone, three + discount);
    assert.equal(price.total, price.instagram + price.web);
  }
  assert.equal(quotePrice(plans, "shop", 1, follower, campaign)?.total, 2200);
  assert.equal(quotePrice(plans, "shop", 6, follower, campaign)?.total, 17800);
  assert.equal(quotePrice(plans, "shop", 6, follower, { ...campaign, stackable: true })?.total, 16700);
  assert.equal(quotePrice(plans, "set-standard", 6, follower), null);
});
test("handles Japan boundaries, leap month and report dates", () => {
  assert.equal(jstMonth(new Date("2028-02-29T14:59:59Z")), "2028-02-01");
  assert.equal(jstMonth(new Date("2028-02-29T15:00:00Z")), "2028-03-01");
  assert.equal(addDays(addMonths("2028-02-01", 1), -1), "2028-02-29");
  assert.equal(deadline("2027-01-01", 20), "2026-12-20");
  assert.deepEqual(reportDates(new Date("2028-02-29T20:59:00Z")), []);
  assert.deepEqual(reportDates(new Date("2028-02-29T21:00:00Z")), [{ kind: "final", month: "2028-02-01", from: "2028-02-01", through: "2028-02-29" }]);
  assert.equal(reportDates(new Date("2028-03-07T21:00:00Z")).at(-1)?.kind, "first");
  assert.equal(reportDates(new Date("2028-03-14T21:00:00Z")).at(-1)?.kind, "mid");
});
test("aggregates distinct delivery days and existing positions, and handles zero impressions", () => {
  const result = summarize([
    { day: "2028-02-01", placement_id: "home-latest", impressions: 4, clicks: 1 },
    { day: "2028-02-01", placement_id: "article-end", impressions: 6, clicks: 1 },
  ], [{ day: "2028-02-02", placement_id: "home-latest" }]);
  assert.equal(result.days, 2);
  assert.equal(result.impressions, 10);
  assert.equal(result.ctr, 20);
  assert.equal(ctr(3, 0), 0);
  assert.equal(result.byPosition["article-end"].clicks, 1);
});
test("does not mutate source order and accepts only safe form values", () => {
  const input = [1, 2, 3, 4];
  assert.deepEqual(shuffled(input, () => 0), [2, 3, 4, 1]);
  assert.deepEqual(input, [1, 2, 3, 4]);
  assert.equal(externalUrl("https://www.instagram.com/harmonypalette/", true), "https://www.instagram.com/harmonypalette/");
  for (const val of ["javascript:alert(1)", "http://127.0.0.1", "https://localhost", "https://me:token@host.com/", "https://0x7f000001/"])
    assert.throws(() => externalUrl(val));
  assert.throws(() => email("spammer@example.com\r\nBcc: victim@example.com"));
  assert.throws(() => month("2028-02-29"));
  assert.equal(sameOrigin(new Request("https://site.example/a", { headers: { origin: "https://other.example" } })), false);
  const headers = { origin: "https://site.example", "x-forwarded-host": "site.example", "x-forwarded-proto": "https" };
  assert.equal(sameOrigin(new Request("http://localhost:3000/a", { headers: { ...headers, "sec-fetch-site": "same-origin" } })), true);
  assert.equal(sameOrigin(new Request("http://localhost:3000/a", { headers: { ...headers, "sec-fetch-site": "cross-site" } })), false);
});
