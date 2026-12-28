import { describe, expect, it } from "vitest";

import { jumpCells, jumpGrid, jumpHexSize, lean, mainDirections, REACH } from "./jumpMap";

const way = (points: [number, number, number][]) => ({
  x: points.map((p) => p[0]), y: points.map((p) => p[1]), heat: points.map((p) => p[2]), ratio: points.map(() => 2),
});

describe("the maps of overaim and underaim", () => {
  it("has the start of the jumps in its middle, and draws none longer than its edge", () => {
    const size = jumpHexSize(0.45);
    const grid = jumpGrid(size);
    const middle = (v: number[]) => (Math.min(...v) + Math.max(...v)) / 2;
    expect(Math.abs(middle(grid.map((h) => h.x)) - REACH)).toBeLessThan(2 * size);
    expect(Math.abs(middle(grid.map((h) => h.y)) - REACH)).toBeLessThan(2 * size);
    const cells = jumpCells(way([[-200, 0, 0.8], [-200, 1, 0.5], [REACH + 60, 0, 0.9]]), size);
    expect(cells).toHaveLength(1);
    expect(cells[0]).toMatchObject({ misses: 2, heat: 0.8 });
    expect(cells[0].x).toBeLessThan(REACH);
  });

  it("names the one or two directions most clearly hot misses move in (y points down)", () => {
    expect(mainDirections(way([[-200, 0, 0.8], [-180, 5, 0.6], [0, 200, 0.9], [150, -150, 0.1]]))).toEqual(["left"]);
    expect(mainDirections(way([[0, -200, 0.8], [-150, 150, 0.8]]))).toEqual(["down-left", "up"]);
    expect(mainDirections(way([[-200, 0, 0.2]]))).toEqual([]);
  });

  it("tells a lean from chance", () => {
    expect([lean(3262, 4335), lean(60, 20), lean(12, 9), lean(0, 0)]).toEqual(["under", "over", "even", "even"]);
  });
});
