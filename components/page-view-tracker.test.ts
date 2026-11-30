import assert from "node:assert/strict";
import { before, beforeEach, mock, test } from "node:test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

let pathname = "/";
let ref: { current: string | null } = { current: null };
const events: string[] = [];
mock.module("react", {
  namedExports: {
    useRef: () => ref,
    useEffect: (effect: () => void) => { effect(); effect(); }, // StrictMode effect replay.
  },
});
mock.module("next/navigation", { namedExports: { usePathname: () => pathname } });
mock.module(pathToFileURL(resolve("lib/site-analytics.ts")), {
  namedExports: { recordSiteAnalyticsEvent: async (name: string) => { events.push(name); } },
});
let PageViewTracker: typeof import("./page-view-tracker").PageViewTracker;
before(async () => { ({ PageViewTracker } = await import("./page-view-tracker")); });
beforeEach(() => { pathname = "/"; ref = { current: null }; events.length = 0; });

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
