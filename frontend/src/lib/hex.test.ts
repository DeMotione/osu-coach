import { describe, expect, it } from "vitest";

import { chartTheme, hexTone } from "../charts/palette";
import { HEX_R, MIN_HEX_PX, hexAt, hexCells, hexCentre, hexGrid, hexPath, hexSize } from "./hex";

describe("the hex map's grid", () => {
  it("puts a point in the hexagon whose centre is nearest", () => {
    for (const [x, y] of [[0, 0], [100.3, 57.9], [511, 383], [255.5, 191.2]]) {
      const { q, r } = hexAt(x, y);
      const c = hexCentre(q, r);
      const nearest = Math.min(...[-1, 0, 1].flatMap((dq) => [-1, 0, 1].map((dr) => {
        const o = hexCentre(q + dq, r + dr);
        return Math.hypot(o.x - x, o.y - y);
      })));
      expect(Math.hypot(c.x - x, c.y - y)).toBeCloseTo(nearest, 6);
    }
  });

  it("covers the playfield, every point in a hexagon of the grid", () => {
    const grid = hexGrid(512, 384);
    const keys = new Set(grid.map((h) => `${h.q},${h.r}`));
    expect(grid.length).toBeGreaterThan(1500);
    for (let x = 0; x <= 512; x += 7) for (let y = 0; y <= 384; y += 7) expect(keys.has(`${hexAt(x, y).q},${hexAt(x, y).r}`)).toBe(true);
  });

  it("gathers the misses of a hexagon: how many, and the hottest spot", () => {
    const c = hexCentre(4, 3);
    const cells = hexCells([c.x, c.x + 1, 300], [c.y, c.y, 200], [0.2, 0.8, 0.5], [1.4, 2.5, 1.9]);
    expect(cells.map((c) => [c.misses, c.heat, c.ratio])).toEqual([[1, 0.5, 1.9], [2, 0.8, 2.5]]);
  });

  it("keeps its hexagons small, but never too small to see on a playfield drawn small", () => {
    expect(hexSize(1.2)).toBe(HEX_R); // a playfield drawn 614 px wide: 6 osu!px are 7 px
    expect(hexSize(0.29) * 0.29).toBeGreaterThanOrEqual(MIN_HEX_PX); // a small tablet area: 148 px wide
    expect(hexSize(0.29) * 0.29).toBeLessThan(MIN_HEX_PX + 0.2);
    expect(hexSize(0)).toBe(HEX_R); // not drawn yet
  });

  it("draws a hexagon from its six corners", () => {
    expect(hexPath(0, 0, HEX_R).match(/[ML]/g)).toHaveLength(6);
  });

  it("has two tones: grey, turning pink as a spot gets hot", () => {
    for (const theme of [chartTheme(true), chartTheme(false)]) {
      const rgb = (c: string) => (c.match(/\d+/g) ?? []).map(Number);
      const tones = [0, 0.25, 0.5, 1].map((h) => hexTone(h, theme));
      const fromGrey = tones.map((t) => Math.hypot(...rgb(t).map((v, i) => v - rgb(tones[0])[i])));
      expect(new Set(tones).size).toBe(4);
      expect(fromGrey).toEqual([...fromGrey].sort((a, b) => a - b)); // further from the grey the hotter
      expect(hexTone(-1, theme)).toBe(tones[0]);
    }
  });
});
