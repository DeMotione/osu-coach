/**
 * Behaviour: the heat map of the Aim page is large enough to read, however small my tablet area is (#214). A failing
 * test here means the app broke a rule: fix the code, not the test (see "Behaviour tests" in AGENTS.md).
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Schemas } from "../api/client";
import AimPage from "../pages/AimPage";

const q = vi.hoisted(() => ({ setup: {} as Record<string, unknown> }));

vi.mock("../lib/theme", () => ({ useTheme: () => ({ dark: true }) }));
vi.mock("../charts/Chart", () => ({ Chart: () => null }));
vi.mock("../components/Clicks", () => ({ ClicksView: () => null }));
vi.mock("../api/queries", () => {
  const aim: Schemas["AimPage"] = {
    kpis: { jump_miss_rate: 0.05, near_miss_share: 0.4, jump_along_pct: -2 },
    worst_quadrant: null, quadrants: [], directions: [], distances: [], angles: [],
  };
  const heat = (kind: Schemas["AimHeat"]["kind"]): Schemas["AimHeat"] => ({
    kind, average: 0.04, notes: 5000, misses: 200, plays: 12, level: 5.2, above_level: 1.5,
    left_out: { stream_notes: 0, tapping_misses: 0, hard_plays: 0 },
    x: [100, 400], y: [80, 300], heat: [0.6, 0.15], ratio: [2.4, 1.4],
  });
  return {
    useAim: () => ({ data: aim, isLoading: false, error: null }),
    useAimHeat: (kind: Schemas["AimHeat"]["kind"]) => ({ data: heat(kind) }),
    useAimOverUnder: () => ({ data: undefined }),
    useSetup: () => ({ data: q.setup }),
    useAnalysedReplays: () => ({ data: [] }),
    useClicks: () => ({ data: undefined }),
  };
});

/** A small area in the corner of a middle-sized tablet, as in the issue. */
const SETUP = {
  device: "tablet", handedness: "right", client: "stable", screen_w_px: 1920, screen_h_px: 1080,
  area_w_mm: 54, area_h_mm: 40, area_x_mm: 27, area_y_mm: 20, tablet_w_mm: 152, tablet_h_mm: 95,
};

const show = () =>
  render(
    <MemoryRouter>
      <AimPage />
    </MemoryRouter>,
  );
/** The playfield's height, as a share of the drawing's. */
const height = () => {
  const map = screen.getByRole("img", { name: /^The .* you miss, on/ });
  const drawing = Number(map.querySelector("svg")?.getAttribute("viewBox")?.split(" ")[3]);
  return Number(map.querySelector(".tablet-drawing__playfield")?.getAttribute("height")) / drawing;
};
/** How wide a pink spot is on the screen, px. */
const spot = () => {
  const hot = document.querySelector(".tablet-heat__hot");
  const xs = (hot?.getAttribute("d") ?? "").replace(/^M|Z$/g, "").split("L").map((c) => Number(c.split(",")[0]));
  const scale = Number(/scale\(([\d.]+)/.exec(hot?.parentElement?.getAttribute("transform") ?? "")?.[1]);
  return (Math.max(...xs) - Math.min(...xs)) * scale * (500 / 1000); // the drawing's 1000 units are 500 px wide here
};
const area = () => document.querySelector(".tablet-drawing__area");

beforeEach(() => {
  q.setup = { ...SETUP };
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(500);
});

describe("The size of the heat map", () => {
  it("fills its drawing with the playfield at first, however small my area is (#214)", () => {
    show();
    expect(height()).toBeGreaterThan(0.9);
    expect(area()).toBeNull();
  });

  it("has pink spots large enough to see at a glance (#214)", () => {
    show();
    const near = spot();
    expect(near).toBeGreaterThan(8);
    fireEvent.click(screen.getByText("Whole tablet", { exact: true }));
    expect(near).toBeGreaterThan(1.5 * spot());
  });

  it("shows my area on the whole tablet if I choose (#214)", () => {
    show();
    fireEvent.click(screen.getByText("Whole tablet", { exact: true }));
    expect(area()).not.toBeNull();
    expect(height()).toBeLessThan(0.4);
    fireEvent.click(screen.getByText("Playfield", { selector: ".segmented__option *, .segmented__option" }));
    expect(height()).toBeGreaterThan(0.9);
  });

  it("stays as I chose when I look at the slider ends (#214)", () => {
    show();
    fireEvent.click(screen.getByText("Whole tablet", { exact: true }));
    fireEvent.click(screen.getByText("Slider ends", { exact: true }));
    expect(area()).not.toBeNull();
  });

  it("offers the whole screen with a mouse, and no zoom for the over- and underaim, which has no place on it (#214)", () => {
    q.setup = { ...SETUP, device: "mouse" };
    show();
    expect(screen.queryByRole("radiogroup", { name: "Zoom" })).toBeNull();
    fireEvent.click(screen.getByText("Misses", { exact: true }));
    expect(height()).toBeGreaterThan(0.9);
    fireEvent.click(screen.getByText("Whole screen", { exact: true }));
    expect(height()).toBeLessThan(0.8);
  });
});
