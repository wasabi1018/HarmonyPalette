"use client";

import { useEffect, useRef } from "react";
import { useAnalyticsPageKey } from "@/lib/analytics/page-key";
import { recordSiteAnalyticsEvent } from "@/lib/site-analytics";

export function PageViewTracker({ enabled }: { enabled: boolean }) {
  const pageKey = useAnalyticsPageKey();
  const lastPath = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled || !pageKey || lastPath.current === pageKey) return;
    // Count initial displays and route changes, including returning to a page.
    // The ref only suppresses repeated effects for the current display.
    lastPath.current = pageKey;
    const [pathname] = pageKey.split("?", 1);
    const event = pathname === "/advertising" || pathname === "/advertising/"
      ? "advertising_page_view"
      : "page_view";
    void recordSiteAnalyticsEvent(event).catch(() => undefined);
  }, [enabled, pageKey]);

  return null;
}
