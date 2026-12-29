import { describe, expect, it } from "vitest";

import type { Schemas } from "../api/client";
import { meaningful, moversSentence, skillTrends, trendSentence, weakestNow } from "./skillTrends";

const row = (key: string, aim: number | null, speed: number | null = null): Schemas["PeriodRow"] => ({
  key, plays: 6, maps: 6, new_maps: 6, minutes: 30, comfort_stars: null, avg_stars: null, max_stars_passed: null, max_stars_fc: null,
  accuracy: null, misses_per_100: null, ur: null, stream_bpm: null, few_plays: false, skills: {},
  star_levels: {
    ...(aim === null ? {} : { aim: { stars: aim, low: null, high: null } }),
    ...(speed === null ? {} : { speed: { stars: speed, low: null, high: null } }),
  },
});

describe("skillTrends", () => {
  it("gives each skill with a level its timeline, latest value and change since the first", () => {
    const trends = skillTrends([row("2026-W44", 6.8), row("2026-W45", 7.1, 6.2)], "week",
      [{ key: "aim", label: "Jumps" }, { key: "speed", label: "Tapping speed" }, { key: "reading", label: "Reading" }], true);
    expect(trends.map((t) => t.key)).toEqual(["aim", "speed"]); // no level of reading: left out
    expect(trends[0].last).toBeCloseTo(7.1);
    expect(trends[0].change).toBeCloseTo(0.3);
    expect(trends[1].change).toBeNull(); // one week so far
  });

  it("calls a tenth of a star (or 2 points) a change", () => {
    expect(meaningful(0.12, true)).toBe(true);
    expect(meaningful(0.05, true)).toBe(false);
    expect(meaningful(-3, false)).toBe(true);
    expect(meaningful(null, true)).toBe(false);
  });
  describe("in words", () => {
    const rows = [row("2026-W44", 6.8, 6.5), row("2026-W46", 7.4, 6.3), row("2026-W47", 7.1, 6.2)];
    const [aim, speed] = skillTrends(rows, "week", [{ key: "aim", label: "Jumps" }, { key: "speed", label: "Tapping speed" }], true);
    const today = new Date(2026, 10, 18); // in week 47

    it("starts with the weakest skill now", () => {
      expect(weakestNow([aim, speed])?.key).toBe("speed");
      expect(weakestNow([])).toBeUndefined();
    });

    it("says how the chosen skill moved and when it was best", () => {
      expect(trendSentence(aim, rows, "week", true, today)).toBe("Jumps went up by 0.3 stars since the week of 26 Oct. Your best week was 9 Nov, with 7.4 stars.");
      expect(trendSentence(speed, rows, "week", true, today)).toMatch(/^Tapping speed fell by 0\.3 stars/);
      const rising = [row("2026-W46", 6.8), row("2026-W47", 7.1)];
      const [up] = skillTrends(rising, "week", [{ key: "aim", label: "Jumps" }], true);
      expect(trendSentence(up, rising, "week", true, today)).toMatch(/This week is your best so far\.$/);
      expect(trendSentence(up, rising, "week", true, new Date(2026, 11, 27))).toMatch(/The newest week is your best so far\.$/);
    });

    it("names the skills that moved most, and claims no change from one week", () => {
      expect(moversSentence([aim, speed], true)).toBe("Of all skills, Jumps rose most and Tapping speed fell most.");
      const one = [row("2026-W47", 7.1)];
      const [first] = skillTrends(one, "week", [{ key: "aim", label: "Jumps" }], true);
      expect(moversSentence([first], true)).toBeNull();
      expect(trendSentence(first, one, "week", true, today)).toContain("no change to show yet");
    });
  });
});
