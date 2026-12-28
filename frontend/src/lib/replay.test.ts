import { describe, expect, it } from "vitest";

import { ballProgress, cursorAt, frameAt, keysHeld, nextMistake, noteOpacity, playerClock, pointAt, previousMistake, sliderPath, type Mistake, type PlaybackNote } from "./replay";

const note = (over: Partial<PlaybackNote>): PlaybackNote => ({
  kind: "circle", time: 1000, end_time: 1000, x: 0, y: 0, combo: 1, colour: 0, spans: 1, path: [], result: 300,
  head_hit: true, end_hit: null, error: null, ...over,
});

describe("the replay player's arithmetic", () => {
  it("finds the frame at a moment and the cursor between two frames", () => {
    expect(frameAt([0, 10, 20], -1)).toBe(-1);
    expect(frameAt([0, 10, 20], 10)).toBe(1);
    expect(frameAt([0, 10, 20], 19)).toBe(1);
    expect(frameAt([0, 10, 20], 99)).toBe(2);
    const f = { t: [0, 10], x: [0, 100], y: [50, 50], keys: [5, 0] };
    expect(cursorAt(f, 5)).toEqual({ x: 50, y: 50, keys: 5 });
    expect(cursorAt(f, -5)).toEqual({ x: 0, y: 50, keys: 5 });
    expect(cursorAt({ t: [], x: [], y: [], keys: [] }, 0)).toBeNull();
  });

  it("names the keys held; stable's K1 also sets M1, shown as K1 alone", () => {
    expect(keysHeld(5)).toEqual({ k1: true, k2: false, m1: false, m2: false });
    expect(keysHeld(2)).toEqual({ k1: false, k2: false, m1: false, m2: true });
  });

  it("moves a slider's ball along its path and back over a repeat", () => {
    const s = note({ kind: "slider", time: 0, end_time: 200, spans: 2, path: [0, 0, 100, 0] });
    const p = sliderPath(s);
    expect(pointAt(p, 0.25)).toEqual({ x: 25, y: 0 });
    expect(ballProgress(s, 50)).toBeCloseTo(0.5);
    expect(ballProgress(s, 150)).toBeCloseTo(0.5); // on the way back
    expect(ballProgress(s, 190)).toBeCloseTo(0.1);
    expect(ballProgress(s, 999)).toBe(0);
  });

  it("fades a note in before its time and out after it; Hidden fades it out before", () => {
    const pb = { preempt: 600, fade_in: 400, hidden: false };
    const c = note({});
    expect(noteOpacity(c, 300, pb)).toBe(0);
    expect(noteOpacity(c, 600, pb)).toBeCloseTo(0.5);
    expect(noteOpacity(c, 1000, pb)).toBe(1);
    expect(noteOpacity(c, 1300, pb)).toBe(0);
    expect(noteOpacity(c, 950, { ...pb, hidden: true })).toBeLessThan(0.5);
  });

  it("steps to the next and previous mistake, past the one shown", () => {
    const ms = [100, 200, 300].map((time) => ({ time }) as Mistake);
    expect(nextMistake(ms, 0)?.time).toBe(100);
    expect(nextMistake(ms, 100)?.time).toBe(200);
    expect(nextMistake(ms, 300)).toBeUndefined();
    expect(previousMistake(ms, 300)?.time).toBe(200);
    expect(previousMistake(ms, 100)).toBeUndefined();
  });

  it("shows the time as m:ss.t", () => {
    expect(playerClock(0)).toBe("0:00.0");
    expect(playerClock(83_456)).toBe("1:23.5");
    expect(playerClock(-5)).toBe("0:00.0");
  });
});
