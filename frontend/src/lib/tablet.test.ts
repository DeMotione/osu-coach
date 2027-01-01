import { describe, expect, it } from "vitest";

import type { Schemas } from "../api/client";
import { mouseSpace, mouseView, overEdge, pastEdge, playfieldIn, previewView, ratio, size, tabletOf, tabletView, ticks } from "./tablet";

const setup = (over: Partial<Schemas["SetupModel"]>) =>
  ({ device: "tablet", screen_w_px: 1920, screen_h_px: 1080, ...over }) as Schemas["SetupModel"];

describe("the tablet, its area and the playfield", () => {
  it("puts the playfield at 80 % of the screen's height, 4 : 3, centred and shifted down by 8 osu!px", () => {
    const pf = playfieldIn(1920, 1080, { x: 0, y: 0, w: 1920, h: 1080 });
    expect(pf.h).toBeCloseTo(864);
    expect(pf.w).toBeCloseTo(1152);
    expect(pf.x).toBeCloseTo(384);
    expect(pf.y).toBeCloseTo(108 + 8 * (864 / 384));
  });

  it("maps the screen onto the area: the playfield in mm", () => {
    const v = tabletView(setup({ area_w_mm: 96, area_h_mm: 54, area_x_mm: 76, area_y_mm: 47.5, tablet_w_mm: 152, tablet_h_mm: 95 }));
    expect(v.unit).toBe("mm");
    expect(v.tablet && !v.assumed).toBe(true);
    expect(v.area).toEqual({ x: 28, y: 20.5, w: 96, h: 54 });
    expect(v.playfield.w).toBeCloseTo(57.6);
    expect(v.playfield.h).toBeCloseTo(43.2);
    expect(v.playfield.x).toBeCloseTo(28 + 19.2);
  });

  it("draws an area without a position in the tablet's middle, and one without a tablet on a plain surface", () => {
    const centred = tabletView(setup({ area_w_mm: 60, area_h_mm: 40, tablet_w_mm: 152, tablet_h_mm: 95 }));
    expect(centred.assumed).toBe(true);
    expect(centred.area).toEqual({ x: 46, y: 27.5, w: 60, h: 40 });
    const plain = tabletView(setup({ area_w_mm: 60, area_h_mm: 40 }));
    expect(plain.tablet).toBe(false);
    expect(plain.surface.w).toBeGreaterThan(60);
  });

  it("shows the screen for a mouse or an area not set", () => {
    expect(tabletView(setup({ device: "mouse", area_w_mm: 60, area_h_mm: 40 })).unit).toBe("px");
    expect(tabletView(setup({})).area).toBeNull();
  });

  it("keeps an area reaching past the tablet's edge whole", () => {
    const v = tabletView(setup({ area_w_mm: 100, area_h_mm: 60, area_x_mm: 20, area_y_mm: 30, tablet_w_mm: 152, tablet_h_mm: 95 }));
    expect(v.frame.x).toBe(-30);
    expect(v.frame.w).toBe(182);
    expect(v.surface).toEqual({ x: 0, y: 0, w: 152, h: 95 });
  });

  it("tells when the area sticks out of the tablet, on any side", () => {
    const at = (area_x_mm: number, area_y_mm: number, over = {}) =>
      overEdge(tabletView(setup({ area_w_mm: 60, area_h_mm: 40, area_x_mm, area_y_mm, tablet_w_mm: 152, tablet_h_mm: 95, ...over })));
    expect(at(76, 47.5)).toBe(false);
    expect(at(30, 20)).toBe(false); // in the corner, touching both edges
    expect(at(29, 47.5)).toBe(true);
    expect(at(123, 47.5)).toBe(true);
    expect(at(76, 19)).toBe(true);
    expect(at(76, 76)).toBe(true);
    expect(at(76, 47.5, { tablet_w_mm: null, area_w_mm: 400 })).toBe(false); // no tablet, no edge
    expect(at(76, 47.5, { area_w_mm: 200, area_x_mm: null })).toBe(true); // too wide wherever it lies
  });

  it("works out how far a mouse moves to cross the screen", () => {
    expect(mouseSpace(setup({ mouse_dpi: 800, ingame_sens: 2 }))?.w).toBeCloseTo(30.48);
    expect(mouseSpace(setup({ mouse_dpi: 800 }))?.w).toBeCloseTo(60.96); // no sensitivity: osu!'s 1.0
    expect(mouseSpace(setup({ mouse_dpi: 800 }))?.h).toBeCloseTo(34.29);
    expect(mouseSpace(setup({}))).toBeNull();
  });

  it("knows tablets by their size, and writes sizes and ratios", () => {
    expect(tabletOf(152, 95)?.name).toMatch(/CTL-472/);
    expect(tabletOf(150, 95)).toBeUndefined();
    expect(size(58, 45.24)).toBe("58 × 45.2");
    expect(ratio(1920, 1080)).toBe("1.78 : 1");
    expect(ticks(152, 50)).toEqual([0, 50, 100, 150]);
  });
});

describe("the view of a mouse", () => {
  it("is the way the mouse goes to cross the screen, from its DPI and osu!'s sensitivity", () => {
    const v = mouseView(setup({ device: "mouse", mouse_dpi: 800, ingame_sens: 2 }));
    expect(v.unit).toBe("mm");
    expect(v.surface.w).toBeCloseTo((1920 / 800 / 2) * 25.4);
    expect(v.playfield.h).toBeCloseTo(v.surface.h * 0.8);
    expect(mouseView(setup({ device: "mouse", mouse_dpi: 800 })).surface.w).toBeCloseTo((1920 / 800) * 25.4); // 1× assumed
    expect(mouseView(setup({ device: "mouse" }))).toMatchObject({ unit: "px", mouse: { mm: null } });
  });

  it("previews the tablet before its area is known, and tells an area past its edge", () => {
    const tablet = { tablet_w_mm: 152, tablet_h_mm: 95 };
    expect(previewView(setup({}))).toBeNull();
    expect(previewView(setup(tablet))).toMatchObject({ tablet: true, area: null, unit: "mm" });
    const at = (x: number) => previewView(setup({ ...tablet, area_w_mm: 60, area_h_mm: 40, area_x_mm: x, area_y_mm: 47.5 }));
    expect([at(30), at(29), at(122), at(123)].map((v) => v && pastEdge(v))).toEqual([false, true, false, true]);
  });
});

describe("an area turned in the tablet driver", () => {
  const AREA = { area_w_mm: 56, area_h_mm: 42, tablet_w_mm: 152, tablet_h_mm: 95 };
  const middle = (over: object) => {
    const v = tabletView(setup({ ...AREA, ...over }));
    const a = v.area!;
    return { tablet: [v.surface.w, v.surface.h], area: [a.w, a.h], at: [a.x + a.w / 2, a.y + a.h / 2].map((n) => +n.toFixed(2)) };
  };

  it("is drawn upright on the tablet as it lies in front of the player", () => {
    expect(middle({ area_x_mm: 34, area_y_mm: 25 })).toEqual({ tablet: [152, 95], area: [56, 42], at: [34, 25] });
    // the same place near the top edge, set in OpenTabletDriver and in lazer with the tablet turned either way
    expect(middle({ area_x_mm: 131.5, area_y_mm: 27, area_rotation: 90 })).toEqual({ tablet: [95, 152], area: [56, 42], at: [27, 20.5] });
    expect(middle({ area_x_mm: 23.31, area_y_mm: 64.99, area_rotation: 270 })).toEqual({ tablet: [95, 152], area: [56, 42], at: [30.01, 23.31] });
    expect(middle({ area_x_mm: 34, area_y_mm: 25, area_rotation: 180 })).toEqual({ tablet: [152, 95], area: [56, 42], at: [118, 70] });
    expect(middle({ area_x_mm: 34, area_y_mm: 25, area_rotation: 3 }).at).toEqual([34, 25]); // a few degrees: not drawn
  });
});
