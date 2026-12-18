import { describe, expect, it } from "vitest";

import type { PlaybackNote } from "./replay";
import { accuracyZones, countUpTo, judgements, keyAt, keyPresses, onScreen, penAt, statsAt, zoneTint } from "./replayStats";

const note = (time: number, result: number, error: number | null = result > 0 ? 0 : null, over: Partial<PlaybackNote> = {}): PlaybackNote => ({
  kind: "circle", time, end_time: time, x: 0, y: 0, combo: 1, colour: 0, spans: 1, path: [], result,
  head_hit: result > 0, end_hit: null, error, ...over,
});

describe("what the replay player shows beside the play", () => {
  it("counts up to a moment", () => {
    expect(countUpTo([1, 2, 2, 5], 2)).toBe(3);
    expect(countUpTo([1, 2], 0)).toBe(0);
    expect(countUpTo([], 9)).toBe(0);
  });

  it("finds each key's presses; stable's K1 holds M1 too and counts as K1", () => {
    const frames = { t: [0, 10, 20, 30, 40, 50], x: [0, 0, 0, 0, 0, 0], y: [0, 0, 0, 0, 0, 0], keys: [0, 5, 0, 8, 9, 0] };
    const [k1, k2, ...rest] = keyPresses(frames);
    expect(k1).toEqual({ key: "K1", down: [10], up: [20] });
    expect(k2).toEqual({ key: "K2", down: [30], up: [50] });
    expect(rest).toEqual([{ key: "M1", down: [40], up: [50] }]); // M1 alone, while K2 was held
    expect(keyAt(k2, 35)).toEqual({ count: 1, held: true });
    expect(keyAt(k2, 50)).toEqual({ count: 1, held: false });
    expect(keyAt(k1, 5)).toEqual({ count: 0, held: false });
  });

  it("counts the judgements, accuracy and unstable rate so far", () => {
    const j = judgements([note(100, 300, -10), note(200, 100, 30), note(300, 0), note(400, 50, 60, { kind: "slider", end_time: 900 })]);
    expect(statsAt(j, 50, 1)).toEqual({ n300: 0, n100: 0, n50: 0, miss: 0, accuracy: null, ur: null, meanError: null });
    const mid = statsAt(j, 300, 1);
    expect([mid.n300, mid.n100, mid.n50, mid.miss]).toEqual([1, 1, 0, 1]);
    expect(mid.accuracy).toBeCloseTo(400 / 900);
    expect(mid.meanError).toBeCloseTo(10);
    expect(mid.ur).toBeCloseTo(200); // errors -10 and 30: deviation 20
    expect(statsAt(j, 1000, 1).n50).toBe(1); // a slider is judged at its end
    expect(statsAt(j, 300, 1.5).ur).toBeCloseTo(200 / 1.5); // DT: in real ms
  });

  it("finds the stretches with many 100s and 50s, a lone one not making a stripe", () => {
    const notes = [
      ...Array.from({ length: 30 }, (_, i) => note(i * 100, 300)), // 0–3 s clean
      ...Array.from({ length: 30 }, (_, i) => note(3000 + i * 100, i % 2 ? 100 : 300)), // 3–6 s: half 100s
      ...Array.from({ length: 30 }, (_, i) => note(6000 + i * 100, i % 3 ? 300 : 50)), // 6–9 s: a third 50s
    ];
    const zones = accuracyZones(notes, 0, 9000, 9);
    expect(zones).toHaveLength(9);
    expect(zones[0].share100).toBe(0);
    expect(zones[4].share100).toBeCloseTo(0.5);
    expect(zones[7].share50).toBeCloseTo(1 / 3, 1);
    expect(zoneTint(zones[0].share100, 0.08, 0.4)).toBe(0);
    expect(zoneTint(zones[4].share100, 0.08, 0.4)).toBe(1);
  });

  it("knows which notes can be on screen", () => {
    const starts = [0, 1000, 2000, 3000];
    expect(onScreen(starts, 500, 800, 1600)).toEqual([2, 3]); // the one at 1000 gone after 1500; 2000 shows from 1200
    expect(onScreen(starts, 1500, 800, 1600)).toEqual([1, 3]);
  });

  it("puts the cursor on the tablet where the playfield is in the area", () => {
    const pf = { x: 10, y: 20, w: 51.2, h: 38.4 };
    expect(penAt(0, 0, pf)).toEqual({ x: 10, y: 20 });
    expect(penAt(512, 384, pf)).toEqual({ x: 61.2, y: 58.4 });
    expect(penAt(-100, 192, pf).x).toBeCloseTo(0); // off the playfield, the same mapping
  });
});
