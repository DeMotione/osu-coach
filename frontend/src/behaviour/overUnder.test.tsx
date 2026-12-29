/**
 * Behaviour: which jumps I overaim and which I underaim, on the Aim page, apart from each other (#199). A failing test
 * here means the app broke a rule: fix the code, not the test (see "Behaviour tests" in AGENTS.md).
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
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
  const heat: Schemas["AimHeat"] = {
    kind: "misses", average: 0.04, notes: 5000, misses: 200, plays: 12, level: 5.2, above_level: 1.5,
    left_out: { stream_notes: 0, tapping_misses: 0, hard_plays: 0 }, x: [], y: [], heat: [], ratio: [],
  };
  const both: Schemas["AimOverUnder"] = {
    jumps: 4000, misses: 200, beside: 50, plays: 12, level: 5.2, above_level: 1.5, hard_plays: 0,
    over: { average: 0.0125, misses: 50, x: [-300], y: [0], heat: [0.9], ratio: [3.1] },
    under: { average: 0.025, misses: 100, x: [0], y: [-250], heat: [0.8], ratio: [2.4] },
  };
  return {
    useAim: () => ({ data: aim, isLoading: false, error: null }),
    useAimHeat: () => ({ data: heat }),
    useAimOverUnder: () => ({ data: both }),
    useSetup: () => ({ data: q.setup }),
    useAnalysedReplays: () => ({ data: [] }),
    useClicks: () => ({ data: undefined }),
  };
});

const TABLET = {
  device: "tablet", screen_w_px: 1920, screen_h_px: 1080, area_w_mm: 58, area_h_mm: 45, area_x_mm: 76, area_y_mm: 47.5,
  tablet_w_mm: 152, tablet_h_mm: 95,
};
const MOUSE = { device: "mouse", screen_w_px: 1920, screen_h_px: 1080, mouse_dpi: 800, ingame_sens: 1 };

const show = () =>
  render(
    <MemoryRouter>
      <AimPage />
    </MemoryRouter>,
  );
const way = (name: string) => screen.getByRole("region", { name });

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(500);
});

describe("Overaim and underaim", () => {
  it("are what I see first when I play with a mouse, each on a map of its own (#199)", () => {
    q.setup = MOUSE;
    show();
    expect(screen.getByRole("heading", { name: /^Where you overaim and underaim/ })).toBeInTheDocument();
    expect(way("Overaim")).toHaveTextContent("50 misses landed past the note (25% of your missed jumps)");
    expect(way("Overaim")).toHaveTextContent("on jumps moving left");
    expect(way("Underaim")).toHaveTextContent("100 misses landed short of the note (50% of your missed jumps)");
    expect(way("Underaim")).toHaveTextContent("on jumps moving up");
    expect(screen.getByText("You underaim more than you overaim")).toBeInTheDocument();
    // each map only its own misses
    expect(way("Overaim").querySelectorAll(".jump-heat__hot")).toHaveLength(1);
    expect(way("Underaim").querySelectorAll(".jump-heat__hot")).toHaveLength(1);
  });

  it("are there for a tablet too, next to the misses and the slider ends (#199)", () => {
    q.setup = TABLET;
    show();
    expect(screen.queryByRole("region", { name: "Overaim" })).toBeNull();
    fireEvent.click(screen.getByText("Over / underaim", { exact: true }));
    expect(way("Overaim")).toBeInTheDocument();
    expect(way("Underaim")).toBeInTheDocument();
  });

  it("measure the jumps in how far my hand moves, and ask for my mouse's DPI when that isn't known (#199)", () => {
    q.setup = MOUSE;
    const { unmount } = show();
    expect(within(way("Overaim")).getAllByText(/^\d+ mm$/).length).toBeGreaterThan(0);
    unmount();
    q.setup = { ...MOUSE, mouse_dpi: null };
    show();
    expect(within(way("Overaim")).getAllByText(/^\d+ px$/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Set your mouse DPI in Setup/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Setup Settings" })).toHaveAttribute("href", "/setup");
  });
});
