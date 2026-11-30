"use client";

import { useEffect, useRef } from "react";
import { useAnalyticsPageKey } from "@/lib/analytics/page-key";

export function ArticleViewTracker({ slug }: { slug: string }) {
  const pageKey = useAnalyticsPageKey();
  const lastDisplay = useRef("");
  useEffect(() => {
    const display = `${slug}:${pageKey}`;
    if (!pageKey || lastDisplay.current === display) return;
    lastDisplay.current = display;
    void fetch(`/api/articles/${encodeURIComponent(slug)}/view?counting=2`, {
      method: "POST",
      keepalive: true,
    }).catch(() => undefined);
  }, [slug, pageKey]);

  return null;
}
