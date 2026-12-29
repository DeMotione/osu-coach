/** The skills' values by period on a real timeline (components/SkillTrends). */
import type { Schemas } from "../api/client";
import { ends, isCurrent, type Period, periodLabel, periodStart, timeline } from "./progressTime";

type Row = Schemas["PeriodRow"];

export interface Trend {
  key: string;
  label: string;
  points: [number, number | null][];
  last: number | null;
  change: number | null;
}

/** Each skill's values by period on a real timeline (star levels with Star Levels, else 0–100 scores). */
export function skillTrends(rows: Row[], period: Period, skills: { key: string; label: string }[], inStars: boolean): Trend[] {
  const value = (r: Row, key: string) => (inStars ? (r.star_levels?.[key]?.stars ?? null) : (r.skills[key] ?? null));
  return skills
    .map((s) => {
      const points = timeline(rows, period, (r) => value(r, s.key));
      const e = ends(points);
      const values = points.filter((p) => p[1] !== null);
      return { ...s, points, last: values.length ? values[values.length - 1][1] : null, change: e ? e.last - e.first : null };
    })
    .filter((t) => t.points.length > 0);
}

/** A change big enough to call up or down: a tenth of a star, or 2 points of a score. */
export const meaningful = (change: number | null, inStars: boolean) => change !== null && Math.abs(change) >= (inStars ? 0.1 : 2);

const PERIOD_NAMES: Record<Period, { this: string; newest: string }> = {
  month: { this: "This month", newest: "The newest month" },
  week: { this: "This week", newest: "The newest week" },
  day: { this: "Today", newest: "The newest day" },
};

/** The skill the page starts with when none was chosen: the weakest one now. */
export const weakestNow = (trends: Trend[]): Trend | undefined =>
  trends.reduce<Trend | undefined>((a, b) => (b.last !== null && (!a || a.last === null || b.last < a.last) ? b : a), undefined);

/** How the chosen skill moved and when it was best: "Accuracy went up by 0.7 stars since the week of 12 Oct. This week
 * is your best so far." */
export function trendSentence(t: Trend, rows: Row[], period: Period, inStars: boolean, today: Date): string {
  const values = t.points.filter((p): p is [number, number] => p[1] !== null);
  if (t.change === null) return `${t.label} has a level for one ${period} so far, so there is no change to show yet.`;
  const keyAt = (time: number) => rows.find((r) => periodStart(r.key)?.getTime() === time)?.key ?? "";
  const shown = (v: number) => (inStars ? `${v.toFixed(1)} stars` : `${v.toFixed(0)} points`);
  const moved = !meaningful(t.change, inStars) ? "held steady" : `${t.change > 0 ? "went up" : "fell"} by ${shown(Math.abs(t.change))}`;
  const top = Math.max(...values.map((p) => p[1]));
  const last = values[values.length - 1];
  const best = keyAt((last[1] === top ? last : values.find((p) => p[1] === top)!)[0]);
  const names = PERIOD_NAMES[period];
  const when =
    best === rows[rows.length - 1].key
      ? `${isCurrent(best, period, today) ? names.this : names.newest} is your best so far.`
      : `Your best ${period} was ${periodLabel(best, today).replace("the week of ", "")}, with ${shown(top)}.`;
  return `${t.label} ${moved} since ${periodLabel(keyAt(values[0][0]), today)}. ${when}`;
}

/** The skills that rose and fell the most: "Of all skills, Spaced streams rose most and Tapping speed fell most." Null:
 * only one period so far. */
export function moversSentence(trends: Trend[], inStars: boolean): string | null {
  if (trends.every((t) => t.change === null)) return null;
  const moved = trends.filter((t) => meaningful(t.change, inStars)).sort((a, b) => b.change! - a.change!);
  const up = moved.find((t) => t.change! > 0);
  const down = moved.findLast((t) => t.change! < 0);
  const parts = [up && `${up.label} rose most`, down && `${down.label} fell most`].filter(Boolean);
  return parts.length ? `Of all skills, ${parts.join(" and ")}.` : "No skill moved much.";
}
