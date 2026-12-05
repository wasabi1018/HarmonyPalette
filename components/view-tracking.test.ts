import assert from "node:assert/strict";
import { before, beforeEach, mock, test } from "node:test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

let pageKey = "/", ref = { current: "" };
const calls: string[] = [];
mock.module("react", { namedExports: { useRef: () => ref, useEffect: (effect: () => void) => { effect(); effect(); } } });
mock.module(pathToFileURL(resolve("lib/analytics/page-key.ts")), { namedExports: { useAnalyticsPageKey: () => pageKey } });
mock.module(pathToFileURL(resolve("lib/site-analytics.ts")), { namedExports: { recordSiteAnalyticsEvent: async (event: string) => { calls.push(event); } } });
let SiteEventTracker: typeof import("./site-event-tracker").SiteEventTracker;
let ArticleViewTracker: typeof import("./article-view-tracker").ArticleViewTracker;
before(async () => {
  ({ SiteEventTracker } = await import("./site-event-tracker"));
  ({ ArticleViewTracker } = await import("./article-view-tracker"));
});
beforeEach((context) => {
  assert.ok("mock" in context);
  pageKey = "/";ref = { current: "" };calls.length = 0;
  context.mock.method(globalThis, "fetch", async (input: string) => { calls.push(input);return new Response(null,{status:204}); });
});

test("page-specific counts include revisits and query navigation without effect duplicates", () => {
  const render = () => SiteEventTracker({ eventName: "home_page_view", sessionKey: "home" });
  render();render();pageKey = "/?filter=a";render();pageKey = "/";render();
  assert.deepEqual(calls, ["home_page_view", "home_page_view", "home_page_view"]);
  ref = { current: "" };render();assert.equal(calls.length,4);
});

test("article page counts use the new endpoint mode and include repeated displays", () => {
  pageKey = "/articles/example";
  const render = () => ArticleViewTracker({ slug: "example" });
  render();render();pageKey = "/articles/example?page=2";render();pageKey = "/articles/example";render();
  assert.deepEqual(calls,Array(3).fill("/api/articles/example/view?counting=2"));
  pageKey = "";render();assert.equal(calls.length,3);
});
