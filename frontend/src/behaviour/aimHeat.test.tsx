/**
 * Behaviour: where on my tablet I miss, on the Aim page. A failing test here means the app broke a rule: fix the code,
 * not the test (see "Behaviour tests" in AGENTS.md).
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Schemas } from "../api/client";
import AimPage from "../pages/AimPage";

const q = vi.hoisted(() => ({ setup: {} as Record<string, unknown>, heats: [] as { kind: string; since?: string; until?: string }[] }));

vi.mock("../lib/theme", () => ({ useTheme: () => ({ dark: true }) }));
vi.mock("../charts/Chart", () => ({ Chart: () => null }));
vi.mock("../components/Clicks", () => ({ ClicksView: () => null }));
vi.mock("../api/queries", () => {
  const aim: Schemas["AimPage"] = {
    kpis: { jump_miss_rate: 0.05, near_miss_share: 0.4, jump_along_pct: -2 },
    worst_quadrant: null,
    quadrants: [{ quadrant: "top-left", miss_rate: 0.05, misses: 5, objects: 100 }],
    directions: [],
    distances: [],
    angles: [],
  };
  const heat = (kind: Schemas["AimHeat"]["kind"]): Schemas["AimHeat"] => ({
    kind, cols: 4, rows: 3, rate: [[0.1, 0.2, null, 0], [0, 0.05, 0.3, 0], [null, 0, 0, 0.1]],
    average: 0.04, notes: kind === "misses" ? 5000 : 800, misses: kind === "misses" ? 200 : 30, plays: 12,
  });
  return {
    useAim: () => ({ data: aim, isLoading: false, error: null }),
    useAimHeat: (kind: Schemas["AimHeat"]["kind"], filter: { since?: string; until?: string } = {}) => {
      q.heats.push({ kind, ...filter });
      return { data: heat(kind) };
    },
    useSetup: () => ({ data: q.setup }),
    useAnalysedReplays: () => ({ data: [{ played_at: "2026-11-20T18:00:00Z" }, { played_at: "2026-12-02T18:00:00Z" }] }),
    useClicks: () => ({ data: undefined }),
  };
});

const SETUP = {
  device: "tablet", handedness: "right", client: "stable", screen_w_px: 1920, screen_h_px: 1080,
  area_w_mm: 58, area_h_mm: 45.24, area_x_mm: 76, area_y_mm: 47.5, tablet_w_mm: 152, tablet_h_mm: 95,
};

const show = () =>
  render(
    <MemoryRouter>
      <AimPage />
    </MemoryRouter>,
  );

beforeEach(() => {
  q.setup = { ...SETUP };
  q.heats = [];
});

describe("The Aim page's heat map", () => {
  it("shows where on my tablet I miss, above my aim weak spots, instead of the quadrant and playfield grids (#199)", () => {
    show();
    const headings = screen.getAllByRole("heading").map((h) => h.textContent ?? "");
    const at = (title: string) => headings.findIndex((h) => h.startsWith(title));
    expect(at("Where you miss on your tablet")).toBeGreaterThanOrEqual(0);
    expect(at("Where you miss on your tablet")).toBeLessThan(at("Aim weak spots"));
    expect(at("Miss rate by screen quadrant")).toBe(-1);
    expect(at("Where on the playfield you miss")).toBe(-1);
    expect(screen.getByRole("img", { name: /on your tablet area/ })).toBeInTheDocument();
  });

  it("shows my misses or, if I choose, the slider ends I miss (#199)", () => {
    show();
    expect(q.heats.at(-1)?.kind).toBe("misses");
    expect(screen.getByText(/200 of 5,000 notes missed/)).toBeInTheDocument();
    fireEvent.click(screen.getByText("Slider ends", { exact: true }));
    expect(q.heats.at(-1)?.kind).toBe("slider_ends");
    expect(screen.getByText(/30 of 800 slider ends missed/)).toBeInTheDocument();
  });

  it("lets me pick the days of the replays it counts (#199)", () => {
    show();
    expect(q.heats.at(-1)).toEqual({ kind: "misses" });
    fireEvent.click(screen.getByRole("button", { name: "Heat map dates: all dates" }));
    const calendar = screen.getByRole("dialog", { name: "Pick the first and the last day" });
    fireEvent.click(within(calendar).getByRole("button", { name: "Wed, 02 Dec" }));
    fireEvent.click(within(calendar).getByRole("button", { name: "Apply" }));
    const picked = q.heats.at(-1);
    expect(picked?.kind).toBe("misses");
    expect(picked?.since && new Date(picked.since) <= new Date("2026-12-02T18:00:00Z")).toBe(true);
    expect(picked?.until && new Date(picked.until) > new Date("2026-12-02T18:00:00Z")).toBe(true);
    expect(new Date(picked?.since ?? 0) > new Date("2026-11-20T18:00:00Z")).toBe(true);
  });

  it("shows under it the area I use and where it sits on my tablet (#199)", () => {
    show();
    expect(screen.getByText("Area").closest(".stat")).toHaveTextContent("58 × 45.2 mm");
    expect(screen.getByText("Position").closest(".stat")).toHaveTextContent("76, 47.5 mm");
    expect(screen.getByText("Covers").closest(".stat")).toHaveTextContent("of 152 × 95 mm");
  });

  it("draws the area in the middle of the tablet, and says so, when its position isn't set (#199)", () => {
    q.setup = { ...SETUP, area_x_mm: null, area_y_mm: null };
    show();
    expect(screen.getByText(/drawn in the middle of the tablet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Setup Tips" })).toHaveAttribute("href", "/setup");
  });
});
