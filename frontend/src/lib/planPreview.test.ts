import { describe, expect, it } from "vitest";

import type { Schemas } from "../api/client";
import { leaves, searchOf, searchWords } from "./planPreview";

const comfort = { skill: "aim", measured: { aim: 60, speed: 40 }, comfort: 6 };
const irt = { ...comfort, levels: { aim: 6.4, speed: 5.9 } };
const map = (m: Partial<Schemas["MapRow"]>) => ({ md5: "a", stars: 6.1, ar: 9.4, relevance: 0.5, mods: "NM", ...m }) as Schemas["MapRow"];
const LEVEL: [number, number] = [9, 9.6];

describe("what a search looks for", () => {
  it("moves the comfort level by the skill's rating (Comfort Score)", () => {
    expect(searchOf({}, comfort, LEVEL).stars).toBeCloseTo(6.1); // 6 + 0.5 * (60 - 50) / 50
    expect(searchOf({ kappa: 1 }, comfort, LEVEL).stars).toBeCloseTo(6.2);
    expect(searchOf({ ratings: '{"aim":100}' }, comfort, LEVEL).stars).toBeCloseTo(6.5);
    expect(searchOf({ skill: "stamina" }, comfort, LEVEL).stars).toBeNull(); // no rating
  });

  it("takes each skill's own stars under Star Levels", () => {
    expect(searchOf({ skill: "speed", kappa: 2 }, irt, LEVEL).stars).toBe(5.9);
    expect(searchOf({ skill: "reading" }, irt, LEVEL).stars).toBe(6); // no level: the comfort level
  });

  it("keeps to the AR around the level, but not with mods", () => {
    expect(searchOf({}, irt, LEVEL).ar).toEqual(LEVEL);
    expect(searchOf({ allow_hr: true }, irt, LEVEL).ar).toBeNull();
    expect(searchOf({ allow_hr: true, ar: "9.2-9.8" }, irt, LEVEL).ar).toEqual([9.2, 9.8]);
    expect(searchOf({ ar: "any" }, irt, LEVEL).ar).toBeNull();
  });

  it("says it in words, the changed ones marked", () => {
    const now = searchOf({}, comfort, LEVEL);
    expect(searchWords(searchOf({ ar: "any" }, comfort, LEVEL), now)).toEqual([
      { text: "6.10 stars", changed: false }, { text: "any AR", changed: true }, { text: "relevance 0.3 or more", changed: false },
    ]);
  });
});

describe("why a map would leave", () => {
  const now = searchOf({}, comfort, LEVEL);
  const why = (o: Parameters<typeof searchOf>[0], m: Partial<Schemas["MapRow"]> = {}, target = 6.1) => leaves(map(m), target, searchOf(o, comfort, LEVEL), now);

  it("marks nothing while nothing differs, and again once a choice is set back", () => {
    expect(why({})).toBeNull();
    expect(why({ kappa: 0.5, min_relevance: 0.3 })).toBeNull();
  });

  it("names the first reason: other skill, AR, stars, relevance", () => {
    expect(why({ skill: "speed", ar: "9.5-9.8" })).toBe("Other skill");
    expect(why({ ar: "9.5-9.8", comfort: 7 })).toBe("AR 9.4 is too low");
    expect(why({ ar: "9.0-9.3" })).toBe("AR 9.4 is too high");
    expect(why({ comfort: 6.5, min_relevance: 0.9 })).toBe("Too easy now");
    expect(why({ comfort: 5.5 })).toBe("Too hard now");
    expect(why({ min_relevance: 0.6 })).toBe("Trains it too little");
  });

  it("keeps a map still within reach of its step's new stars", () => {
    expect(why({ comfort: 6.1 })).toBeNull();
    expect(why({ comfort: 6.1 }, { stars: 5.8 }, 5.8)).toBeNull();
    expect(why({ comfort: 6.1 }, { stars: 5.65 }, 5.8)).toBe("Too easy now");
  });

  it("marks a map with a mod no longer allowed, not what only a search can tell", () => {
    expect(why({}, { mods: "HR" })).toBe("Uses mods you turned off");
    expect(why({ allow_hr: true, ar: "9.0-9.6" }, { mods: "HR" })).toBeNull();
    expect(why({ assessed: "aim,speed" })).toBeNull();
    expect(why({ min_relevance: 0.6 }, { relevance: null })).toBeNull();
  });
});
