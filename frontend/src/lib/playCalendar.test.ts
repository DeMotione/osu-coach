import { describe, expect, it } from "vitest";

import { isoDay } from "./format";
import { calendarSentence, playLevel, playStats } from "./playCalendar";

describe("play calendar", () => {
  it("shades a day by how much was played", () => {
    expect([0, 1, 5, 6, 12].map(playLevel)).toEqual([0, 1, 1, 2, 2]);
  });

  it("counts the days played, the last month's, the longest break and the days since the last play", () => {
    const today = new Date(2026, 10, 18);
    const plays = new Map([
      [isoDay(-200, today), 3],
      [isoDay(-150, today), 1], // 49 days without a play before it
      [isoDay(-10, today), 4],
      [isoDay(-2, today), 2],
    ]);
    expect(playStats(plays, today)).toEqual({ lastYear: 4, lastMonth: 2, longestBreak: 139, first: isoDay(-200, today), daysSince: 2 });
  });

  it("says since when the days are, else when the last play was", () => {
    const today = new Date(2026, 10, 18);
    const says = (...days: number[]) => calendarSentence(playStats(new Map(days.map((d) => [isoDay(-d, today), 1])), today), today);
    expect(says(48, 10, 2)).toBe("All 3 days are since 1 October.");
    expect(says(360, 2)).toBe("You last played 2 days ago.");
    expect(says(360, 1)).toBe("You last played yesterday.");
    expect(says(0)).toBe("You played today.");
    expect(says()).toBe("No plays in the last year.");
  });
});
