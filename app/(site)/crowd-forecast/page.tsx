import type { Metadata } from "next";
import { Suspense } from "react";
import { CrowdForecastCalendar } from "@/components/crowd-forecast/calendar";
import { SiteEventTracker } from "@/components/site-event-tracker";
import { HotelGuideCta } from "@/components/hotels/hotel-guide-cta";
import { readPublicForecast } from "@/lib/crowd-forecast/repository";
import { SponsorSlot } from "@/components/advertising/sponsor-slots";
import { readPlacements } from "@/lib/advertising/repository";
export const revalidate = 300;
export const metadata: Metadata = {
  title: "混雑予想",
  description:
    "ハーモニーランドの混雑予想をカレンダーで確認。営業時間やグリーティングの予定、天気予報を参考に来園日を選べます。",
  alternates: { canonical: "/crowd-forecast" },
};
export default async function CrowdForecastPage() {
  const [forecast, [banner]] = await Promise.all([readPublicForecast(), readPlacements("crowd-calendar")]);
  return (
    <>
      <Suspense fallback={null}><SiteEventTracker eventName="crowd_forecast_page_view" sessionKey="crowd-forecast-view" /></Suspense>
      <CrowdForecastCalendar forecast={forecast} afterCalendar={<SponsorSlot {...banner} />} />
      <HotelGuideCta source="crowd" />
    </>
  );
}
