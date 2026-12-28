import assert from "node:assert/strict";
import { before, beforeEach, mock, test } from "node:test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

let pathname = "/";
let search = "";
let ref: { current: string | null } = { current: null };
const events: string[] = [];
mock.module("react", {
  namedExports: {
    useRef: () => ref,
    useEffect: (effect: () => void) => { effect(); effect(); }, // StrictMode effect replay.
  },
});
mock.module("next/navigation", { namedExports: { usePathname: () => pathname, useSearchParams: () => new URLSearchParams(search) } });
mock.module(pathToFileURL(resolve("lib/site-analytics.ts")), {
  namedExports: { recordSiteAnalyticsEvent: async (name: string) => { events.push(name); } },
});
let PageViewTracker: typeof import("./page-view-tracker").PageViewTracker;
before(async () => { ({ PageViewTracker } = await import("./page-view-tracker")); });
beforeEach(() => { pathname = "/"; search = ""; ref = { current: null }; events.length = 0; });

test("advertising displays with query parameters use the landing page event", () => {
  pathname = "/advertising";
  search = "utm_source=newsletter";
  PageViewTracker({ enabled: true });
  pathname = "/advertising/terms";
  PageViewTracker({ enabled: true });
  assert.deepEqual(events, ["advertising_page_view", "page_view"]);
});

test("initial display counts once even if the effect is replayed or the page rerenders", () => {
  PageViewTracker({ enabled: true });
  PageViewTracker({ enabled: true });
  assert.deepEqual(events, ["page_view"]);
});

test("different pages, returning to a page, and a fresh page load each count", () => {
  PageViewTracker({ enabled: true });
  pathname = "/daily-schedule";
  PageViewTracker({ enabled: true });
  pathname = "/";
  PageViewTracker({ enabled: true });
  ref = { current: null }; // A fresh mount after reloading the document.
  PageViewTracker({ enabled: true });
  assert.deepEqual(events, ["page_view", "page_view", "page_view", "page_view"]);
});

test("disabled tracking and an unavailable route do not count", () => {
  PageViewTracker({ enabled: false });
  assert.deepEqual(events, []);
  pathname = "";
  PageViewTracker({ enabled: true });
  assert.deepEqual(events, []);
  pathname = "/";
  PageViewTracker({ enabled: true });
  assert.deepEqual(events, ["page_view"]);
});

test("query navigation and returning to the previous query each count as a new display", () => {
  pathname = "/articles";
  PageViewTracker({ enabled: true });
  search = "page=2";
  PageViewTracker({ enabled: true });
  search = "";
  PageViewTracker({ enabled: true });
  assert.equal(events.length, 3);
});
