export type ArticleAnalyticsPeriod = {
  rangeDays: number;
  month: string | null;
  startDate: string;
  endDate: string;
  today: string;
};

function offsetDate(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function getAnalyticsPeriod(
  selection: number | string,
  now = new Date(),
): ArticleAnalyticsPeriod {
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const currentMonth = today.slice(0, 7);

  if (typeof selection === "string"
    && /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(selection)
    && selection <= currentMonth) {
    const startDate = `${selection}-01`;
    const monthEnd = new Date(`${startDate}T00:00:00Z`);
    monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 1);
    monthEnd.setUTCDate(0);
    const endDate = selection === currentMonth ? today : monthEnd.toISOString().slice(0, 10);
    return {
      month: selection,
      startDate,
      endDate,
      today,
      rangeDays: Number(endDate.slice(8, 10)),
    };
  }

  const rangeDays = typeof selection === "number" && [7, 30, 90].includes(selection) ? selection : 30;
  return { rangeDays, month: null, startDate: offsetDate(today, 1 - rangeDays), endDate: today, today };
}

export function analyticsDates(period: ArticleAnalyticsPeriod) {
  return Array.from({ length: period.rangeDays }, (_, index) => offsetDate(period.startDate, index));
}
