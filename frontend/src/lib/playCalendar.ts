/** The play calendar's numbers (components/PlayCalendar). */
import { isoDay } from "./format";

/** How busy a day was: 0 = no plays, 1 = a few (1–5), 2 = many. */
export const playLevel = (plays: number) => (plays <= 0 ? 0 : plays <= 5 ? 1 : 2);

/** Days played in the last ``days`` days (up to today), the longest run of days without a play between two played
 * days of the last year, the first day played in it and the days since the last play. */
export function playStats(plays: Map<string, number>, today = new Date()) {
  const played = (back: number) => plays.get(isoDay(-back, today)) ?? 0;
  let lastYear = 0;
  let lastMonth = 0;
  let longestBreak = 0;
  let gap = 0;
  let seen = false;
  let since: number | null = null;
  let first: string | null = null;
  for (let back = 364; back >= 0; back--) {
    if (played(back) > 0) {
      lastYear++;
      if (back < 30) lastMonth++;
      if (seen) longestBreak = Math.max(longestBreak, gap);
      seen = true;
      first ??= isoDay(-back, today);
      gap = 0;
      since = back;
    } else if (seen) gap++;
  }
  return { lastYear, lastMonth, longestBreak, first, daysSince: since };
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const NEW_PLAYER_DAYS = 60;

/** What the calendar says in a sentence: since when the days are, when they all fall into a part of the year, else how
 * long ago the last play was. */
export function calendarSentence(st: ReturnType<typeof playStats>, today = new Date()): string {
  if (!st.lastYear || !st.first || st.daysSince === null) return "No plays in the last year.";
  const [, month, day] = st.first.split("-").map(Number);
  if (st.lastYear > 1 && st.first > isoDay(NEW_PLAYER_DAYS - 364, today)) return `All ${st.lastYear} days are since ${day} ${MONTHS[month - 1]}.`;
  if (st.daysSince === 0) return "You played today.";
  return st.daysSince === 1 ? "You last played yesterday." : `You last played ${st.daysSince} days ago.`;
}
