import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import test, { before, beforeEach, mock, type TestContext } from "node:test";
import { addMonths, jstMonth } from "./model";

type Job = { kind: string; recipient: string; reply_to: string; subject: string; html: string };
let saved: { inquiry: Record<string, unknown>; emails: Job[] } | undefined;
let rate = true;
let tokenValid = true;
let networkFail = false;
let delivered = false;
let processed: string | null;
let lookups = 0;
const afterCallbacks: (() => Promise<void>)[] = [];
const chain = (table: string) => ({
  select: () => chain(table),
  eq: () => chain(table),
  limit: async () => ({ data: table === "advertising_categories" ? [{ id: "valid" }] : saved ? [{ number: 17 }] : [], error: null }),
});
const client = {
  rpc: async (name: string, args: NonNullable<typeof saved>) => {
    if (name === "advertising_rate") { lookups++; return { data: rate }; }
    if (name !== "advertising_submit") throw new Error("Unexpected RPC");
    saved = args;
    return { data: 17 };
  },
  from: chain,
};

const mockFile = (file: string) => pathToFileURL(resolve(__dirname, file));
mock.module("server-only", { defaultExport: {} });
mock.module("next/server", { namedExports: { after: (func: () => Promise<void>) => afterCallbacks.push(func) } });
mock.module(mockFile("repository.ts"), { namedExports: {
  adDb: () => client, checked: (result: { data: unknown }) => result.data,
  readPricing: async () => ({ plans: [{ id: "shop", amounts: { 1: 3300, 6: 17800 }, follower_half_yen: null, first_web_amount: null }, { id: "banner", amounts: { 1: 5500, 3: 15700 }, follower_half_yen: null, first_web_amount: null }, { id: "ig-feed", amounts: {}, follower_half_yen: 6, first_web_amount: null }], follower: { count: 1000, acquired_at: "2026-12-20T00:00:00Z", source: "manual" } }),
  requestFingerprint: () => "address-hash", emailFingerprint: () => "email-hash",
} });
let route: typeof import("../../app/api/advertising/inquiry/route");

before(async () => {
  Object.assign(process.env, { TURNSTILE_SECRET_KEY: "test", RESEND_API_KEY: "test", AD_CONTACT_EMAIL: "owner@example.invalid", AD_FROM_EMAIL: "ads@example.invalid" });
  route = await import(mockFile("../../app/api/advertising/inquiry/route.ts").href);
});
beforeEach(() => {
  saved = undefined; rate = true; tokenValid = true; networkFail = false; delivered = false; processed = null; lookups = 0;
  afterCallbacks.length = 0;
});
function request(override: Record<string, unknown> = {}, origin = "https://local.test") {
  return new Request("https://local.test/api/advertising/inquiry", { method: "POST", headers: { origin, "Content-Type": "application/json" }, body: JSON.stringify({
    id: randomUUID(), plan: "shop", start_month: addMonths(jstMonth(), 1), months: 1, name: "テスト", contact: "担当者", email: "test@example.invalid",
    industry: "カフェ・飲食店", message: "<script>Test</script>", token: "test", consent: true, estimate: 1, ...override,
  }) });
}
function mockFetch(context: TestContext) {
  context.mock.method(globalThis, "fetch", async (url: string | URL, options: RequestInit) => {
    assert.equal(String(url), "https://challenges.cloudflare.com/turnstile/v0/siteverify");
    assert.equal((options.body as URLSearchParams).get("secret"), "test");
    if (networkFail) throw new Error("offline");
    return Response.json({ success: tokenValid, hostname: "local.test", action: "advertising_inquiry" });
  });
}
test("valid inquiry persists server prices and queues notification and acknowledgement together", async (context) => {
  mockFetch(context);
  const id = randomUUID();
  const first = await route.POST(request({ id }));
  assert.equal(first.status, 201);
  assert.equal((await first.json()).number, 17);
  assert.equal((saved?.inquiry.estimate as { total: number }).total, 3300);
  assert.equal(saved?.emails[0].recipient, "owner@example.invalid");
  assert.equal(saved?.emails[0].reply_to, "test@example.invalid");
  assert.ok(saved?.emails[0].html.includes("&lt;script&gt;"));
  assert.equal(saved?.emails[1].recipient, "test@example.invalid");
  assert.match(saved?.emails[1].html ?? "", /掲載枠も確保されません/);
  assert.equal(afterCallbacks.length, 1);
  // The provider is unavailable after persistence; the request remains accepted.
  context.mock.method(client, "rpc", async (name: string, args: NonNullable<typeof saved>) => {
    if (name === "advertising_claim_email") { processed = String((args as unknown as { only_inquiry: string }).only_inquiry); throw new Error("offline"); }
    if (name === "advertising_rate") return { data: true };
    delivered = true;
    return { data: 17 };
  });
  context.mock.method(console, "error", () => undefined);
  await afterCallbacks[0]();
  assert.equal(processed, id);
  assert.equal(delivered, false);
  assert.equal((await route.POST(request({ id }))).status, 200);
  assert.equal(afterCallbacks.length, 1);
});
test("rejects cross-origin, honeypot, malformed addresses, blocked rate and failed validation", async (context) => {
  mockFetch(context);
  assert.equal((await route.POST(request({}, "https://foreign.test"))).status, 403);
  assert.equal((await route.POST(request({ website_check: "filled" }))).status, 400);
  assert.equal((await route.POST(request({ email: "a@site.com\r\nBcc:test@site.com" }))).status, 400);
  assert.equal(lookups, 0);
  rate = false;
  assert.equal((await route.POST(request())).status, 429);
  rate = true;
  tokenValid = false;
  assert.equal((await route.POST(request())).status, 400);
  networkFail = true;
  assert.equal((await route.POST(request())).status, 503);
  assert.equal(saved, undefined);
});

test("accepts multiple selected plans with independent periods and recalculates the total", async (context) => {
  mockFetch(context);
  const start = addMonths(jstMonth(), 1);
  const selections = [{ plan: "shop", months: 6, start_month: start }, { plan: "banner", months: 3, start_month: addMonths(start, 1) }, { plan: "ig-feed", months: 1 }];
  assert.equal((await route.POST(request({ selections, estimate: 1 }))).status, 201);
  const estimate = saved?.inquiry.estimate as { total: number; items: { plan: string; total: number; months: number; storyPosts: number }[] };
  assert.equal(estimate.total, 36500);
  assert.deepEqual(estimate.items.map(({ plan, total, months }) => [plan, total, months]), [["shop", 17800, 6], ["banner", 15700, 3], ["ig-feed", 3000, 1]]);
  assert.deepEqual(estimate.items.map(({ storyPosts }) => storyPosts), [6, 3, 1]);
  for (const job of saved?.emails ?? []) {
    assert.match(job.html, /店舗紹介スポンサー/);
    assert.match(job.html, /バナースポンサー/);
    assert.match(job.html, /フィードPR/);
    assert.match(job.html, /36,500円/);
  }
});

test("rejects duplicate, retired, empty and invalid multi-plan selections", async (context) => {
  mockFetch(context);
  const shop = { plan: "shop", months: 6, start_month: addMonths(jstMonth(), 1) };
  for (const selections of [[], [shop, shop], ...["set-light", "ig-story", "ig-feed-story", "ig-reel-story"].map((plan) => [{ plan, months: 1 }]), [{ ...shop, months: 2 }]]) {
    assert.equal((await route.POST(request({ selections }))).status, 400);
  }
  assert.equal(saved, undefined);
});
