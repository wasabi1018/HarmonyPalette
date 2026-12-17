import { addDays, addMonths, ctr, jstDay, jstMonth } from "./model";

export type WebReport = { kind: "first" | "mid" | "final"; month: string; from: string; through: string };
export function reportDates(now: Date): WebReport[] {
  const today = jstDay(now);
  const month = jstMonth(now);
  const previous = addMonths(month, -1);
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tokyo", hourCycle: "h23", hour: "2-digit" }).format(now));
  // Wait six hours after the month boundary for persisted daily event batches.
  const schedules: WebReport[] = [];
  if (today > month || hour >= 6) schedules.push({ kind: "final", month: previous, from: previous, through: addDays(month, -1) });
  if (Number(today.slice(-2)) > 8 || (Number(today.slice(-2)) === 8 && hour >= 6)) schedules.push({ kind: "first", month, from: month, through: month.slice(0, 7) + "-07" });
  if (Number(today.slice(-2)) > 15 || (Number(today.slice(-2)) === 15 && hour >= 6)) schedules.push({ kind: "mid", month, from: month, through: month.slice(0, 7) + "-14" });
  return schedules;
}

type Stat = { day: string; placement_id: string; impressions: number; clicks: number };
type Delivery = { day: string; placement_id: string };
export function summarize(stats: Stat[], placements: Delivery[]) {
  const totals = { impressions: 0, clicks: 0 };
  const daily: Record<string, typeof totals> = {};
  const byPosition: Record<string, typeof totals> = {};
  for (const row of [...placements.map((row) => ({ ...row, impressions: 0, clicks: 0 })), ...stats]) {
    const day = daily[row.day] ??= { impressions: 0, clicks: 0 };
    const position = byPosition[row.placement_id] ??= { impressions: 0, clicks: 0 };
    for (const entry of [totals, day, position]) { entry.impressions += Number(row.impressions); entry.clicks += Number(row.clicks); }
  }
  return { ...totals, ctr: ctr(totals.clicks, totals.impressions), days: Object.keys(daily).length, daily, byPosition };
}
