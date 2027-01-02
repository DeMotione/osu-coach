import { beforeEach, describe, expect, it } from "vitest";

import { type Area, buildGrid, DEFAULTS, driverArea, edges, findArea, type Line, loadOptions, outlines, saveOptions, usableZone, wholeTablet } from "./areaFinder";
import { heldTablet, overEdge, tabletView } from "./tablet";

type Setup = Parameters<typeof driverArea>[1];
const setup = (over = {}) => ({ device: "tablet", tablet_w_mm: 152, tablet_h_mm: 95, area_rotation: null, screen_w_px: 1920, screen_h_px: 1080, ...over }) as Setup;

/** A box scribbled over ``times`` times, in lines 4 mm apart. */
const scribble = (x0: number, y0: number, x1: number, y1: number, times: number): Line[] =>
  Array.from({ length: times }, () => {
    const line: Line = [];
    for (let y = y0, right = true; y <= y1; y += 4, right = !right) line.push([right ? x0 : x1, y], [right ? x1 : x0, y]);
    return line;
  });
const BOX = buildGrid(152, 95, scribble(40, 20, 110, 75, 3));
const area = (over: Partial<Area> = {}): Area => ({ cx: 70, cy: 40, w: 60, h: 33.75, deg: 0, ...over });

describe("the area found", () => {
  it("has the screen's shape, and its playfield lies in the zone that was reached", () => {
    const { area: a, play, zone } = findArea(BOX, DEFAULTS, 16 / 9);
    expect(a!.w / a!.h).toBeCloseTo(16 / 9);
    expect(play!.h / a!.h).toBeCloseTo(0.8);
    const at = (x: number, y: number) => zone[Math.floor(y * 2) * BOX.w + Math.floor(x * 2)];
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) expect(at(play!.cx + dx * (play!.w / 2 - 0.3), play!.cy + dy * (play!.h / 2 - 0.3))).toBe(1);
  });

  it("is smaller when the whole screen must be comfortable, and taller when asked to be", () => {
    const play = findArea(BOX, DEFAULTS, 16 / 9).area!;
    expect(findArea(BOX, { ...DEFAULTS, target: "screen" }, 16 / 9).area!.w).toBeLessThan(play.w);
    const tall = findArea(BOX, { ...DEFAULTS, taller: 20 }, 16 / 9).area!;
    expect(tall.w / tall.h).toBeCloseTo(16 / 9 / 1.2);
  });

  it("is none where the pen came too few times", () => {
    expect(findArea(buildGrid(152, 95, scribble(40, 20, 110, 75, 1)), { ...DEFAULTS, passes: 4 }, 16 / 9).area).toBeNull();
    expect(findArea(buildGrid(152, 95, []), { ...DEFAULTS, tilt: true }, 16 / 9).area).toBeNull();
  });

  it("keeps the safety margin from the edge", () => {
    const cells = (margin: number) => usableZone(BOX, 3, margin).reduce((n, v) => n + v, 0);
    expect(cells(5)).toBeLessThan(cells(0));
  });
});

describe("the area as the tablet's driver has it", () => {
  it("stands where it was found, however the tablet lies in front of the player", () => {
    for (const turn of [0, 90, 180, 270]) {
      const on = driverArea(area({ cx: 45, cy: 40 }), setup({ area_rotation: turn }));
      expect(on.rotation).toBe(turn);
      const held = heldTablet(setup({ area_rotation: on.rotation, area_x_mm: on.x, area_y_mm: on.y }))!;
      expect([held.x, held.y]).toEqual([45, 40]);
    }
  });

  it("adds a tilt to the turn of the tablet", () => {
    expect(driverArea(area({ deg: -5 }), setup()).rotation).toBe(355);
    expect(driverArea(area({ deg: 5 }), setup({ area_rotation: 90 })).rotation).toBe(95);
  });

  it("stays on the tablet when it is rounded", () => {
    for (const [cx, cy, w, h] of [[30.27, 17.03, 60.54, 34.06], [76, 47.5, 152, 85.5], [121.73, 77.97, 60.54, 34.06]]) {
      const a = driverArea(area({ cx, cy, w, h }), setup());
      expect(overEdge(tabletView(setup({ area_w_mm: a.w, area_h_mm: a.h, area_x_mm: a.x, area_y_mm: a.y })))).toBe(false);
    }
  });

  it("says its sides only when it isn't turned", () => {
    expect(edges({ w: 60, h: 40, x: 70, y: 45, rotation: 0 })).toBe("left 40, top 25, right 100, bottom 65");
    expect(edges({ w: 60, h: 40, x: 70, y: 45, rotation: 5 })).toBeNull();
  });
});

it("the whole tablet, turned as the player's is", () => {
  expect(wholeTablet(setup())).toEqual({ w: 152, h: 95, x: 76, y: 47.5, rotation: 0 });
  expect(wholeTablet(setup({ area_rotation: 90 }))).toEqual({ w: 95, h: 152, x: 76, y: 47.5, rotation: 90 });
  expect(wholeTablet(setup({ tablet_w_mm: null }))).toBeNull();
});

describe("the options", () => {
  beforeEach(() => localStorage.clear());
  it("are kept, and what can't be is the default", () => {
    saveOptions({ ...DEFAULTS, passes: 5, tilt: true });
    expect(loadOptions()).toEqual({ ...DEFAULTS, passes: 5, tilt: true });
    localStorage.setItem("osu-coach-area-finder", JSON.stringify({ target: "play", shape: "any", passes: 99, margin: "x" }));
    expect(loadOptions()).toEqual(DEFAULTS);
    localStorage.setItem("osu-coach-area-finder", "{");
    expect(loadOptions()).toEqual(DEFAULTS);
  });
});

describe("the outline of what was reached", () => {
  const box = (inside: (x: number, y: number) => boolean) => outlines(40, 30, (k) => inside(k % 40, Math.floor(k / 40)));
  it("is one closed line round it, at its edge, and one more round a hole", () => {
    const [line, ...more] = box((x, y) => x >= 10 && x < 30 && y >= 10 && y < 20);
    expect(more).toEqual([]);
    const xs = line.map((p) => p[0]);
    expect(Math.min(...xs)).toBeCloseTo(5, 1);
    expect(Math.max(...xs)).toBeCloseTo(15, 1);
    expect(box((x, y) => Math.hypot(x - 20, y - 15) < 12 && Math.hypot(x - 20, y - 15) > 5)).toHaveLength(2);
  });
  it("closes along the edge of the tablet, and there is none where nothing was reached", () => {
    expect(box(() => true)).toHaveLength(1);
    expect(box(() => false)).toEqual([]);
  });
});
