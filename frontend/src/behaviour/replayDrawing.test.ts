/**
 * Behaviour: what moves in a replay moves smoothly, and nothing flashes. A failing test here means the app broke a
 * rule: fix the code, not the test (see "Behaviour tests" in AGENTS.md).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { chartTheme } from "../charts/palette";
import { drawReplay, makeScene } from "../components/replayCanvas";
import {
  ballAngle, cursorAt, cursorPath, cursorTravel, noteOpacity, sliderBall, sliderPath, trailDots, type Playback, type PlaybackNote,
} from "../lib/replay";
import { keyPresses } from "../lib/replayStats";

const SCREEN_MS = 1000 / 240; // a fast screen's frame

const SLIDER: PlaybackNote = {
  kind: "slider", time: 1000, end_time: 1400, x: 100, y: 100, combo: 1, colour: 0, spans: 2,
  path: [100, 100, 200, 100], result: 300, head_hit: true, end_hit: true, error: 0,
};
const CIRCLE: PlaybackNote = { ...SLIDER, kind: "circle", end_time: 1000, spans: 1, path: [], end_hit: null };
const SHOWS = { preempt: 600, fade_in: 400 };

/** The cursor as osu! saves it: 60 times a second; here it moves right, 2 osu!px a ms. */
const saved = Array.from({ length: 60 }, (_, i) => Math.round((i * 1000) / 60));
const FRAMES: Playback["frames"] = { t: saved, x: saved.map((t) => 2 * t), y: saved.map(() => 100), keys: saved.map(() => 0) };

const moments = (from: number, to: number) => Array.from({ length: Math.floor((to - from) / SCREEN_MS) }, (_, i) => from + i * SCREEN_MS);

describe("Notes of a replay", () => {
  it.each([
    ["a circle", CIRCLE, false], ["a slider", SLIDER, false], ["a circle with Hidden", CIRCLE, true], ["a slider with Hidden", SLIDER, true],
  ])("never light up again once %s started to go", (_what, note, hidden) => {
    const seen = moments(note.time - SHOWS.preempt, note.end_time + 300).map((t) => noteOpacity(note, t, { ...SHOWS, hidden }));
    const brightest = seen.indexOf(Math.max(...seen));
    for (let i = brightest + 1; i < seen.length; i++) expect(seen[i]).toBeLessThanOrEqual(seen[i - 1]);
    expect(seen[seen.length - 1]).toBe(0);
  });

  it("have a ball and a ring that open and close instead of blinking, however short the slider", () => {
    for (const length of [40, 100, 400]) {
      const note = { ...SLIDER, end_time: SLIDER.time + length };
      const seen = moments(note.time - 50, note.end_time + 300).map((t) => sliderBall(note, t).ring);
      for (let i = 1; i < seen.length; i++) expect(Math.abs(seen[i] - seen[i - 1])).toBeLessThan(0.1);
    }
  });

  it("have a ball that faces the way it rolls, also at the very end of the slider and on its way back", () => {
    const path = sliderPath(SLIDER);
    for (const t of [1000, 1100, 1199]) expect(ballAngle(SLIDER, path, t)).toBeCloseTo(0);
    for (const t of [1201, 1300, 1400]) expect(Math.abs(ballAngle(SLIDER, path, t))).toBeCloseTo(Math.PI);
  });
});

describe("A slider in osu! coach's own look", () => {
  beforeEach(() => {
    vi.stubGlobal("Path2D", class { moveTo() {} lineTo() {} });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("fades as one picture: its white edge doesn't shine through it", () => {
    const ways: { how: string; opacity: number }[] = [];
    const context = (log: boolean) => {
      const canvas = { width: 854, height: 480 };
      const target: Record<string, unknown> = { canvas, globalAlpha: 1, getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) };
      target.stroke = (body?: unknown) => void (log && body && ways.push({ how: "stroke", opacity: target.globalAlpha as number }));
      target.drawImage = () => void (log && ways.push({ how: "picture", opacity: target.globalAlpha as number }));
      return new Proxy(target, { get: (o, k) => (k in o ? o[k as string] : () => undefined) }) as unknown as CanvasRenderingContext2D;
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => context(false)) as never);
    const pb: Playback = {
      radius: 36, ...SHOWS, hidden: false, rate: 1, hit300: 30, hit100: 70, hit50: 110, start: 0, end: 2000,
      frames: FRAMES, notes: [SLIDER], mistakes: [],
    };
    const scene = makeScene(pb, chartTheme(true), "sans-serif", null);
    for (const t of [500, 700, 1450, 1500]) {
      ways.length = 0;
      drawReplay(context(true), scene, t, 854);
      expect(ways).toEqual([{ how: "picture", opacity: noteOpacity(SLIDER, t, pb) }]);
    }
  });
});

describe("The cursor's trail and the pen on the tablet", () => {
  it("follow the cursor on every frame of my screen, not only where osu! saved it", () => {
    const ts = moments(400, 600);
    const ends = ts.map((t) => {
      const path = cursorPath(FRAMES, t, 120);
      return [path[0].x, path[path.length - 1].x];
    });
    for (let i = 0; i < ts.length; i++) {
      expect(ends[i][1]).toBeCloseTo(cursorAt(FRAMES, ts[i])!.x); // it reaches the cursor
      if (i) for (const end of [0, 1]) expect(ends[i][end] - ends[i - 1][end]).toBeCloseTo(2 * SCREEN_MS, 0); // and moves as evenly
    }
  });

  it("is a line without gaps, however fast I move, and its dots fade where they are", () => {
    const travel = cursorTravel(FRAMES);
    let before = new Map<number, number>();
    for (const t of moments(400, 600)) {
      const dots = trailDots(FRAMES, travel, t, 120, 4);
      for (let i = 1; i < dots.length; i++) expect(dots[i].x - dots[i - 1].x).toBeCloseTo(4);
      const now = new Map(dots.map((d) => [Math.round(d.x), d.age]));
      for (const [x, age] of now) if (before.has(x)) expect(age).toBeGreaterThan(before.get(x)!);
      expect([...now.keys()].filter((x) => before.has(x)).length).toBeGreaterThan(before.size ? dots.length - 5 : -1);
      before = now;
    }
  });
});

describe("The keys beside a replay", () => {
  it("show each press as long as the replay says I held it: one finger can be much quicker than the other", () => {
    // from a real replay: the left key held 90 ms and more, the right one 19 to 41 ms
    const t = [0, 90, 100, 128, 200, 297, 310, 329, 400];
    const keys = [1, 0, 2, 0, 1, 0, 2, 0, 0];
    const [left, right] = keyPresses({ t, keys, x: t.map(() => 0), y: t.map(() => 0) });
    expect(left.up.map((up, i) => up - left.down[i])).toEqual([90, 97]);
    expect(right.up.map((up, i) => up - right.down[i])).toEqual([28, 19]);
  });
});
