import { describe, expect, it } from "vitest";

import type { Schemas } from "../api/client";
import { bpmRanges, groupWords, keysVerdict, lateInMap, streamSpeedFacts, timingAt, timingVerdict } from "./tappingWords";

const group = (shares: [string, number][]): Schemas["KeyGroup"] => ({
  presses: shares.length ? 1000 : 0,
  shares: shares.map(([key, share]) => ({ key, share })),
  hold_ms: 60,
});
const keys = (streams: [string, number][], chatter = 0, other: [string, number][] = [["K1", 0.9], ["K2", 0.1]]): Schemas["KeyUsage"] => ({
  streams: group(streams),
  other: group(other),
  chatter_per_1000: chatter,
});

describe("timingVerdict", () => {
  it("calls a few ms centred, more early or late", () => {
    expect(timingVerdict(-1)?.tone).toBe("good");
    expect(timingVerdict(-1.9)).toMatchObject({ lead: "Your timing is centred.", more: "1.9 ms early on average is nothing to fix." });
    expect(timingVerdict(5)).toMatchObject({ lead: "You tap a little late.", more: expect.stringMatching(/^5.0 ms on average/) });
    expect(timingVerdict(-12)?.tone).toBe("bad");
    expect(timingVerdict(null)).toBeNull();
  });
});

describe("keysVerdict", () => {
  it("puts chatter first, then streams not alternated", () => {
    expect(keysVerdict(keys([["K1", 0.5], ["K2", 0.5]], 6), 0.95)?.lead).toMatch(/double-press/);
    expect(keysVerdict(keys([["K1", 0.5], ["K2", 0.5]], 2), 0.95)?.tone).toBe("good"); // normal bounce
    expect(keysVerdict(keys([["K1", 0.7], ["K2", 0.3]]), 0.6)?.lead).toMatch(/alternate 60% of stream notes/);
  });

  it("adds up the left and the right keys of osu!stable and lazer in streams", () => {
    const fine = keysVerdict(keys([["K1", 0.23], ["K2", 0.26], ["L", 0.24], ["R", 0.26], ["M1", 0.01]]), 0.97);
    expect(fine?.tone).toBe("good");
    expect(fine?.lead).toBe("In streams you use both fingers: left 48%, right 52%.");
  });

  it("leaves the shares to the bars when only two keys are shown, and only describes the other notes (#156)", () => {
    expect(keysVerdict(keys([["L", 0.6], ["R", 0.4]], 0, [["L", 0.75], ["R", 0.25]]), 0.83)).toEqual({
      tone: "good",
      lead: "In streams you use both fingers.",
      more: "On other notes you mostly tap with the left one.",
    });
    expect(keysVerdict(keys([["L", 0.6], ["R", 0.4]], 0, [["L", 0.5], ["R", 0.5]]), 0.83)?.more).toBe("");
  });

  it("says nothing without streams, and nothing without presses", () => {
    expect(keysVerdict(keys([], 0, [["K1", 1]]), null)).toBeNull();
    expect(keysVerdict(keys([], 0, []), null)).toBeNull();
    expect(keysVerdict(keys([], 9, [["K1", 1]]), null)?.lead).toMatch(/double-press/);
  });
});

describe("timingAt", () => {
  it("says how early or late a place is, and the share of all hits there", () => {
    const h = { centers: [-130.5, 1.5], n300: [0, 90], n100: [1, 9], n50: [0, 0], total: 100, share300: 0.9, share100: 0.1, share50: 0, mean: 0 };
    expect(timingAt(h, 0)).toBe("131 ms early: 300 0.00%, 100 1.00%, 50 0.00%");
    expect(timingAt(h, 1)).toBe("2 ms late: 300 90.00%, 100 9.00%, 50 0.00%");
  });
});

describe("streamSpeedFacts", () => {
  const row = (bpm: number, ur: number | null, weak = false, objects = 500): Schemas["StreamSpeedRow"] => ({
    bpm, ur, weak, objects, tap_miss_rate: 0, speed_aim_rate: 0, ur_best: null, ur_plays: 1, ur_trend: null,
  });

  it("takes the lowest UR as the best control and the highest weak one as the worst, of speeds with enough notes", () => {
    const facts = streamSpeedFacts({ comfort_bpm: null, limit_bpm: null, rows: [row(90, 80, false, 10), row(100, 118), row(140, 278, true), row(150, 222, true), row(160, 400, true, 5), row(170, 300), row(180, null)] });
    expect(facts.rows.map((r) => r.bpm)).toEqual([100, 140, 150, 170]);
    expect(facts.best?.bpm).toBe(100);
    expect(facts.worst?.bpm).toBe(140);
    expect(facts.weak.map((r) => r.bpm)).toEqual([140, 150]);
  });

  it("knows nothing without streams", () => {
    expect(streamSpeedFacts(null)).toEqual({ rows: [], best: null, weak: [], worst: null });
  });
});

describe("names", () => {
  it("joins neighbouring speeds", () => {
    expect(bpmRanges([140, 150, 160, 170, 230, 260])).toEqual(["140 to 179", "230", "260"]);
  });

  it("writes the groups out in words", () => {
    expect(["16–31 notes", "64+ notes", "240–269 BPM"].map(groupWords)).toEqual(["16 to 31 notes", "64 notes and more", "240 to 269 BPM"]);
  });
});

describe("lateInMap", () => {
  const along = (points: [number, number][]): Schemas["StreamsOverTime"] => ({
    bands: [],
    band_width: 20,
    notes: 0,
    session: { step: 1, lines: [] },
    map: { step: 0.5, lines: [{ key: "overall", points: points.map(([miss_rate, n], i) => ({ x: i / 2, miss_rate, ur: null, n })) }] },
  });

  it("says so when streams fall apart in the last third of maps", () => {
    expect(lateInMap(along([[1, 200], [1, 200], [1.2, 200], [4, 200], [5, 200], [6, 200]]))).toMatch(/Late in maps/);
  });

  it("says nothing without a clear difference or with too few notes", () => {
    expect(lateInMap(along([[2, 200], [2, 200], [2, 200], [2.2, 200], [2.1, 200], [2.3, 200]]))).toBeNull();
    expect(lateInMap(along([[1, 10], [1, 10], [1, 10], [9, 10], [9, 10], [9, 10]]))).toBeNull();
  });
});
