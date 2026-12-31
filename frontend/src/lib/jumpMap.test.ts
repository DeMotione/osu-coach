import { describe, expect, it } from "vitest";

import { landedAt, lean, mainDirections, REACH, sidePath } from "./jumpMap";

const way = (points: [number, number, number][]) => ({
  x: points.map((p) => p[0]), y: points.map((p) => p[1]), heat: points.map((p) => p[2]), ratio: points.map(() => 2),
});
const names = (points: [number, number, number][]) => mainDirections(way(points)).map((d) => d.name);

describe("the maps of overaim and underaim", () => {
  it("names the one or two directions most clearly hot misses move in (y points down)", () => {
    expect(names([[-200, 0, 0.8], [-180, 5, 0.6], [0, 200, 0.9], [150, -150, 0.1]])).toEqual(["left"]);
    expect(names([[0, -200, 0.8], [-150, 150, 0.8]])).toEqual(["down-left", "up"]);
    expect(names([[-200, 0, 0.2]])).toEqual([]);
    expect(mainDirections(way([[-200, 0, 0.8], [-600, 5, 0.6]]))).toEqual([{ name: "left", turn: 4, misses: 2, heat: 0.8, ratio: 2 }]);
  });

  it("draws a side from the circle's edge to the map's", () => {
    const nums = (sidePath(0).match(/-?[\d.]+/g) ?? []).map(Number);
    expect(Math.hypot(nums[0], nums[1])).toBeCloseTo(1, 3);
    expect(Math.hypot(nums[2], nums[3])).toBeCloseTo(REACH, 3);
  });

  it("draws every click on the map, one far off at its edge, on its side", () => {
    expect(landedAt(1.2, -0.5)).toEqual({ x: 1.2, y: -0.5 });
    const far = landedAt(-6, 0);
    expect(far.x).toBeLessThan(-2);
    expect(far.x).toBeGreaterThan(-REACH);
    expect(landedAt(0, 0)).toEqual({ x: 0, y: 0 });
  });

  it("tells a lean from chance", () => {
    expect([lean(3262, 4335), lean(60, 20), lean(12, 9), lean(0, 0)]).toEqual(["under", "over", "even", "even"]);
  });
});
