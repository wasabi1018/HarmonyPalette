"use client";

import { usePathname, useSearchParams } from "next/navigation";

export function useAnalyticsPageKey() {
  const pathname = usePathname();
  const search = useSearchParams()?.toString() ?? "";
  return pathname ? `${pathname}${search ? `?${search}` : ""}` : "";
}
