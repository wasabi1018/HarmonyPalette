"use client";

import { useEffect } from "react";
import { useAnalyticsPageKey } from "@/lib/analytics/page-key";
import { japanCalendarDate } from "@/lib/analytics/daily-visitor";
import { getOrCreateVisitorState, markVisitorRecorded } from "@/lib/analytics/visitor";
import { recordUniqueVisitor } from "@/lib/site-analytics";

export function UniqueVisitorTracker({ enabled }: { enabled: boolean }) {
  const pageKey = useAnalyticsPageKey();
  useEffect(() => {
    if (!enabled || !pageKey) return;
    const record = async () => {
      const state = getOrCreateVisitorState(window.localStorage, Date.now(), () => window.crypto.randomUUID());
      const date = japanCalendarDate();
      if (state.recordedDate === date) return;
      await recordUniqueVisitor(state.token);
      markVisitorRecorded(window.localStorage, state, date);
    };
    // Serialize initial ID creation across tabs where browser locks are supported.
    void (navigator.locks ? navigator.locks.request("harmony-palette:visitor", record) : record())
      .catch(() => undefined);
  }, [enabled, pageKey]);
  return null;
}
