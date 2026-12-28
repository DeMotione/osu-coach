/** "Since last time" on the Overview: a skill's last two weeks with a value, and the plays between them. */
import type { Schemas } from "../api/client";
import { dayLabel, periodStart } from "./progressTime";

/** With fewer plays than about this between two points, a change says nothing. */
export const ENOUGH_PLAYS = 20;

export interface SinceLast {
  was: number;
  now: number;
  /** the weeks' first days: "14 Dec" */
  from: string;
  to: string;
  plays: number;
}

/** Null: too few plays between the last two points, or only one point. */
export function sinceLast(rows: Schemas["PeriodRow"][], key: string, inStars: boolean): SinceLast | null {
  const value = (r: Schemas["PeriodRow"]) => (inStars ? r.star_levels?.[key]?.stars : r.skills[key]) ?? null;
  const at = rows.flatMap((r, i) => (value(r) !== null && periodStart(r.key) ? [i] : []));
  if (at.length < 2) return null;
  const [a, b] = at.slice(-2);
  const plays = rows.slice(a + 1, b + 1).reduce((n, r) => n + r.plays, 0);
  if (plays < ENOUGH_PLAYS) return null;
  return { was: value(rows[a])!, now: value(rows[b])!, from: dayLabel(periodStart(rows[a].key)!), to: dayLabel(periodStart(rows[b].key)!), plays };
}

/** "Accuracy went up by 0.2 SR, over 31 plays.": the change between the two numbers as shown. */
export function sinceLastText(label: string, s: SinceLast, digits: number, unit: string): string {
  const change = Number(s.now.toFixed(digits)) - Number(s.was.toFixed(digits));
  const by = Math.abs(change).toFixed(digits);
  const what = Number(by) === 0 ? "stayed the same" : `went ${change > 0 ? "up" : "down"} by ${by} ${unit}`;
  return `${label} ${what}, over ${s.plays} plays.`;
}
