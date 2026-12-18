/*
  Pure helpers for the admin dashboard's numbers, chart and activity feed.
  The queries live in lib/admin/dashboard-stats.ts.
*/

export type MonthCount = { month: string; label: string; count: number };

/** "2026-12" style key for a date, in UTC (matches date_trunc on timestamptz in a UTC session). */
export function monthKey(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/**
 * The last `months` calendar months ending with the month of `now`, oldest
 * first, with a zero for any month the query returned no row for.
 */
export function fillMonths(rows: { month: string; count: number }[], now: Date, months = 6): MonthCount[] {
  const counts = new Map(rows.map((r) => [r.month, r.count]));
  const out: MonthCount[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const key = monthKey(d);
    out.push({
      month: key,
      label: d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }),
      count: counts.get(key) ?? 0,
    });
  }
  return out;
}

/** Bar heights in px for the chart, scaled to the tallest bar. A zero month gets no bar. */
export function barHeights(counts: number[], maxPx: number): number[] {
  const max = Math.max(0, ...counts);
  return counts.map((c) => (max === 0 || c === 0 ? 0 : Math.max(4, Math.round((c / max) * maxPx))));
}

/** "just now", "9 min ago", "3 hr ago", "2 days ago", then a short date. */
export function relativeTime(then: Date, now: Date): string {
  const s = Math.max(0, Math.round((now.getTime() - then.getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d} ${d === 1 ? "day" : "days"} ago`;
  return then.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
