"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { recordSiteAnalyticsEvent } from "@/lib/site-analytics";

export function PageViewTracker({ enabled }: { enabled: boolean }) {
  const pathname = usePathname();
  const lastPath = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled || !pathname || lastPath.current === pathname) return;
    // Count initial displays and route changes, including returning to a page.
    // The ref only suppresses repeated effects for the current display.
    lastPath.current = pathname;
    void recordSiteAnalyticsEvent("page_view").catch(() => undefined);
  }, [enabled, pathname]);

  return null;
}
