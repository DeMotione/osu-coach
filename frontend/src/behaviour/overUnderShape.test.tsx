/**
 * Behaviour: the maps of overaim and underaim show the circle I had to click and where my missed clicks landed around it
 * (#215). A failing test here means the app broke a rule: fix the code, not the test (see "Behaviour tests" in AGENTS.md).
 */
import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Schemas } from "../api/client";
import { JumpHeat } from "../components/JumpHeat";
import { handView } from "../lib/tablet";

vi.mock("../lib/theme", () => ({ useTheme: () => ({ dark: false }) }));

const data = {
  jumps: 4000, misses: 5, beside: 0, plays: 12, level: 5, above_level: 1.5, hard_plays: 0,
  // both on jumps moving left: overaimed ones land left of the circle, underaimed ones right of it
  over: { average: 0.02, misses: 2, x: [-300], y: [0], heat: [0.9], ratio: [3], landed_x: [-1.3, -9], landed_y: [0.1, 0] },
  under: { average: 0.02, misses: 3, x: [-600], y: [0], heat: [0.9], ratio: [3], landed_x: [1.2, 1.5, 1.1], landed_y: [0, 0.2, -0.4] },
} as Schemas["AimOverUnder"];
/** The issue's area: its shape isn't the screen's. */
const NARROW = {
  device: "tablet", screen_w_px: 1920, screen_h_px: 1080, area_w_mm: 54, area_h_mm: 40, area_x_mm: 27, area_y_mm: 20,
  tablet_w_mm: 152, tablet_h_mm: 95,
};
const MOUSE = { device: "mouse", screen_w_px: 1920, screen_h_px: 1080, mouse_dpi: 800, ingame_sens: 1 };

const show = (setup: object = NARROW) => render(<JumpHeat view={handView(setup as Schemas["SetupModel"])} data={data} />);
const map = (name: string) => within(screen.getByRole("region", { name })).getByRole("img");
const num = (e: Element | null, a: string) => Number(e?.getAttribute(a));
const clicks = (name: string) => [...map(name).querySelectorAll(".jump-heat__click")].map((c) => ({ x: num(c, "cx"), y: num(c, "cy") }));
/** How far right of the circle's middle the coloured side is. */
const side = (name: string) => {
  const [x] = (/M(-?[\d.]+)/.exec(map(name).querySelector(".jump-heat__hot")?.getAttribute("d") ?? "") ?? []).slice(1).map(Number);
  return x;
};

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(300);
});

describe("The maps of overaim and underaim", () => {
  it("show the circle I had to click, with room around it (#215)", () => {
    show();
    for (const name of ["Overaim", "Underaim"]) {
      const circle = num(map(name).querySelector(".jump-heat__circle"), "r");
      expect(circle).toBeGreaterThan(40);
      expect(num(map(name).querySelector(".jump-heat__around"), "r")).toBeGreaterThan(2 * circle);
    }
  });

  it("show where each missed click landed, one far off at the map's edge (#215)", () => {
    show();
    const r = num(map("Overaim").querySelector(".jump-heat__circle"), "r");
    expect(clicks("Overaim")).toHaveLength(2);
    expect(clicks("Underaim")).toHaveLength(3);
    for (const c of clicks("Overaim")) expect(c.x).toBeLessThan(-r); // outside the circle, on its left
    for (const c of clicks("Underaim")) expect(c.x).toBeGreaterThan(r);
    for (const c of clicks("Overaim")) expect(Math.hypot(c.x, c.y)).toBeLessThan(150);
  });

  it("colour the side of the circle the clicks I miss more than usual land on, however long the jump (#215)", () => {
    show();
    expect(screen.getByRole("region", { name: "Underaim" })).toHaveTextContent("on jumps moving left: the coloured side");
    expect(side("Overaim")).toBeLessThan(0);
    expect(side("Underaim")).toBeGreaterThan(0);
  });

  it.each([["a tablet area of another shape", NARROW], ["a mouse", MOUSE]])("are round with %s, with nothing written over them (#215)", (_, setup) => {
    show(setup);
    const svg = map("Overaim").querySelector("svg");
    expect(svg?.getAttribute("width")).toBe(svg?.getAttribute("height"));
    expect(svg?.querySelector("ellipse, text")).toBeNull();
    expect(screen.getAllByText(/^A CS 4 circle for your hand:/)[0]).toHaveTextContent(/\d+ mm wide/);
  });
});
