/**
 * Progress periods on a real timeline: a month, an ISO week or a day by its key, and the gaps between periods with
 * plays, so a chart puts 2021-09 and 2024-11 three years apart and doesn't draw a line through the years between.
 */

export type Period = "month" | "week" | "day";

const DAY_MS = 86_400_000;
const LENGTH_DAYS: Record<Period, number> = { month: 31, week: 7, day: 1 };

/** When a period starts (local midnight): "2026-11" → 1 Nov 2026, "2026-W47" → Monday of ISO week 47, "2026-11-18". */
export function periodStart(key: string): Date | null {
  let m = /^(\d{4})-(\d{2})$/.exec(key);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, 1);
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  m = /^(\d{4})-W(\d{2})$/.exec(key);
  if (m) {
    // ISO week 1 is the week with 4 January in it; weeks start on Monday
    const jan4 = new Date(Number(m[1]), 0, 4);
    const monday = new Date(jan4.getFullYear(), 0, 4 - ((jan4.getDay() + 6) % 7));
    return new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + (Number(m[2]) - 1) * 7);
  }
  return null;
}

/** Points [time, value] of the periods with a value, with a break (a null) where periods without plays lie between
 * two of them: a line chart doesn't join across the gap. */
export function timeline<R extends { key: string }>(rows: R[], period: Period, value: (r: R) => number | null | undefined): [number, number | null][] {
  const out: [number, number | null][] = [];
  let last: number | null = null;
  for (const r of rows) {
    const v = value(r);
    const start = periodStart(r.key);
    if (v === null || v === undefined || !Number.isFinite(v) || !start) continue;
    const t = start.getTime();
    if (last !== null && t - last > LENGTH_DAYS[period] * 1.5 * DAY_MS) out.push([(last + t) / 2, null]);
    out.push([t, v]);
    last = t;
  }
  return out;
}

/** The first and the last value of a timeline (to tell the change between them). */
export function ends(points: [number, number | null][]): { first: number; last: number } | null {
  const values = points.filter((p): p is [number, number] => p[1] !== null);
  return values.length >= 2 ? { first: values[0][1], last: values[values.length - 1][1] } : null;
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "14 Dec" */
export const dayLabel = (d: Date) => `${d.getDate()} ${MONTH_NAMES[d.getMonth()]}`;

/** A year older than this needs saying with its day (days). */
const YEAR_DAYS = 366;

const old = (d: Date, today: Date) => today.getTime() - d.getTime() > YEAR_DAYS * DAY_MS;

/** "14 Dec", with the year when it is more than a year before ``today``: "14 Dec 2021" */
const dayAndYear = (d: Date, today: Date) => (old(d, today) ? `${dayLabel(d)} ${d.getFullYear()}` : dayLabel(d));

/** A period as people say it: "Oct 2026", "the week of 29 Sep", "29 Sep" (with ``today``: the year too, if it is long
 * ago). */
export function periodLabel(key: string, today?: Date): string {
  const d = periodStart(key);
  if (!d) return key;
  if (/^\d{4}-\d{2}$/.test(key)) return `${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
  const day = today ? dayAndYear(d, today) : dayLabel(d);
  return key.includes("W") ? `the week of ${day}` : day;
}

/** When a period starts, short: "Oct 2026" (months), "12 Oct" (weeks and days). */
export const startLabel = (start: Date, period: Period, today: Date) =>
  period === "month" ? `${MONTH_NAMES[start.getMonth()]} ${start.getFullYear()}` : dayAndYear(start, today);

/** The days of a period: "Dec 2026", "21 to 27 Dec", "28 Sep to 4 Oct", "27 Dec". */
export function periodDays(key: string, today: Date): string {
  const d = periodStart(key);
  if (!d || !key.includes("W")) return periodLabel(key, today);
  const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 6);
  const from = d.getMonth() === end.getMonth() ? String(d.getDate()) : dayLabel(d);
  return `${from} to ${dayAndYear(end, today)}`;
}

/** The start of the period ``by`` periods later (before, when negative). */
export function shiftPeriod(start: Date, period: Period, by: number): Date {
  return period === "month"
    ? new Date(start.getFullYear(), start.getMonth() + by, 1)
    : new Date(start.getFullYear(), start.getMonth(), start.getDate() + by * LENGTH_DAYS[period]);
}

/** Whether ``today`` is in the period: "this week". */
export function isCurrent(key: string, period: Period, today: Date): boolean {
  const d = periodStart(key);
  return d !== null && d <= today && today < shiftPeriod(d, period, 1);
}

/** Whether ``next`` is the period right after ``key``. */
export function follows(key: string, next: string, period: Period): boolean {
  const [a, b] = [periodStart(key), periodStart(next)];
  return a !== null && b !== null && shiftPeriod(a, period, 1).getTime() === b.getTime();
}

/** Starts of periods to mark on an axis from ``first`` to ``last`` (times): every period, or every few so there are at
 * most ``steps`` steps between them. The last one is always marked. */
export function periodTicks(first: number, last: number, period: Period, steps: number): number[] {
  const count = Math.round((last - first) / ((period === "month" ? 30.44 : LENGTH_DAYS[period]) * DAY_MS));
  const step = Math.max(1, Math.ceil(count / steps));
  const end = new Date(last);
  return Array.from({ length: Math.floor(count / step) + 1 }, (_, i) => shiftPeriod(end, period, -i * step).getTime()).reverse();
}

type Point = [number, number];

/** A timeline's line in two parts: ``solid`` between neighbouring periods, ``dashed`` over the periods without plays. */
export function lineParts(points: [number, number | null][]): { solid: [Point, Point][]; dashed: [Point, Point][] } {
  const solid: [Point, Point][] = [];
  const dashed: [Point, Point][] = [];
  let last: Point | null = null;
  let gap = false;
  for (const p of points) {
    if (p[1] === null) gap = true;
    else {
      if (last) (gap ? dashed : solid).push([last, p as Point]);
      last = p as Point;
      gap = false;
    }
  }
  return { solid, dashed };
}
