import { expect, it } from "vitest";

import type { Schemas } from "../api/client";
import { betterText, dayTime, planPlays, playsText } from "./planPlays";

type Play = Schemas["AnalysedReplay"];

const MADE = "2026-12-26T18:00:00Z";
const row = (md5: string, title = md5) => ({ md5, title, artist: "A", version: "V" }) as Schemas["MapRow"];
const play = (md5: string, minute: number, misses = 0) =>
  ({ key: `${md5}${minute}`, beatmap_md5: md5, misses, played_at: new Date(Date.parse(MADE) + minute * 60_000).toISOString() }) as Play;
const stages = [{ stage: "Warm-up", maps: [row("a")] }, { stage: "Comfort", maps: [row("b", "ANiMA"), row("a")] }];

it("lists the plan's maps played since it was made, step by step", () => {
  const found = planPlays(stages, [play("b", 9, 2), play("x", 3), play("b", 5, 4), play("a", 7), play("a", -5)], MADE);
  expect(found.map((p) => [p.stage, p.key])).toEqual([["Warm-up", "a7"], ["Comfort", "b5"], ["Comfort", "b9"]]);
  const shown = new Map([["Comfort", { maps: [row("a")] }]]); // a map in two steps counts where it is on screen
  expect(planPlays(stages, [play("a", 7)], MADE, shown).map((p) => p.stage)).toEqual(["Comfort"]);
  expect(betterText(found)).toBe("ANiMA got better: 4 misses, then 2.");
  expect(betterText(planPlays(stages, [play("b", 5, 1), play("b", 9, 0)], MADE))).toBe("ANiMA got better: 1 miss, then none.");
  expect(betterText(planPlays(stages, [play("b", 5, 1), play("b", 9, 3)], MADE))).toBeNull();
});

it("says how many plays are still needed to compare", () => {
  expect(playsText([play("a", 1), play("x", 2), play("a", -9)], MADE)).toBe("2 new plays, 18 more to compare.");
  expect(playsText([play("a", 1)], MADE)).toBe("1 new play, 19 more to compare.");
  expect(playsText(Array.from({ length: 20 }, (_, i) => play("a", i + 1)), MADE)).toBe("20 new plays: enough to compare your skill before and after.");
});

it("writes a day and a time on this computer's clock", () => {
  expect(dayTime(new Date(2026, 11, 26, 19, 5).toISOString(), new Date(2026, 11, 28))).toBe("26 Dec 19:05");
  expect(dayTime(null)).toBe("–");
});
