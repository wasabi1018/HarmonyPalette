"use client";

import { useEffect, useRef } from "react";
import { useAnalyticsPageKey } from "@/lib/analytics/page-key";
import type { SiteAnalyticsEvent } from "@/lib/articles/types";
import { recordSiteAnalyticsEvent } from "@/lib/site-analytics";

export function SiteEventTracker({
  eventName,
  sessionKey,
}: {
  eventName: SiteAnalyticsEvent;
  sessionKey: string;
}) {
  const pageKey = useAnalyticsPageKey();
  const lastDisplay = useRef("");
  useEffect(() => {
    const display = `${sessionKey}:${eventName}:${pageKey}`;
    if (!pageKey || lastDisplay.current === display) return;
    lastDisplay.current = display;
    void recordSiteAnalyticsEvent(eventName).catch(() => undefined);
  }, [eventName, sessionKey, pageKey]);

  return null;
}
