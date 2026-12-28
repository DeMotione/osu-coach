/**
 * Behaviour: where on my tablet I miss, on the Aim page. A failing test here means the app broke a rule: fix the code,
 * not the test (see "Behaviour tests" in AGENTS.md).
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Schemas } from "../api/client";
import { chartTheme, hexTone } from "../charts/palette";
import { TabletHeat } from "../components/TabletHeat";
import { tabletView } from "../lib/tablet";
import AimPage from "../pages/AimPage";

const q = vi.hoisted(() => ({
  setup: {} as Record<string, unknown>,
  heats: [] as { kind: string; since?: string; until?: string }[],
  spots: { x: [100, 400], y: [80, 300], heat: [0.6, 0.15], ratio: [2.4, 1.4] },
}));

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
    kind, average: 0.04, notes: kind === "misses" ? 5000 : 800, misses: kind === "misses" ? 200 : 30, plays: 12,
    level: 5.2, above_level: 1.5,
    left_out: kind === "misses" ? { stream_notes: 1204, tapping_misses: 87, hard_plays: 2 } : { stream_notes: 0, tapping_misses: 0, hard_plays: 2 },
    ...q.spots,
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
  q.spots = { x: [100, 400], y: [80, 300], heat: [0.6, 0.15], ratio: [2.4, 1.4] };
});

describe("The Aim page's heat map", () => {
  it("shows where on my tablet I miss, below the jump charts, instead of the quadrant and playfield grids (#199)", () => {
    show();
    const headings = screen.getAllByRole("heading").map((h) => h.textContent ?? "");
    const at = (title: string) => headings.findIndex((h) => h.startsWith(title));
    expect(at("By jump distance")).toBeGreaterThanOrEqual(0);
    expect(at("By jump distance")).toBeLessThan(at("Where you miss on your tablet"));
    expect(at("Miss rate by screen quadrant")).toBe(-1);
    expect(at("Where on the playfield you miss")).toBe(-1);
    expect(screen.getByRole("img", { name: /on your tablet area/ })).toBeInTheDocument();
  });

  it("shows my misses or, if I choose, the slider ends I miss (#199)", () => {
    show();
    expect(q.heats.at(-1)?.kind).toBe("misses");
    expect(screen.getByText(/200 aim misses of 5,000 notes counted/)).toBeInTheDocument();
    fireEvent.click(screen.getByText("Slider ends", { exact: true }));
    expect(q.heats.at(-1)?.kind).toBe("slider_ends");
    expect(screen.getByText(/30 missed of 800 slider ends counted/)).toBeInTheDocument();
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
    expect(screen.getByText("Width").closest(".stat")).toHaveTextContent("58 mm");
    expect(screen.getByText("Height").closest(".stat")).toHaveTextContent("45.2 mm");
    expect(screen.getByText("Centre").closest(".stat")).toHaveTextContent("76, 47.5 mm");
    expect(screen.getByText("Covers").closest(".stat")).toHaveTextContent("of 152 × 95 mm");
  });

  it("draws the area in the middle of the tablet, and says so, when its position isn't set (#199)", () => {
    q.setup = { ...SETUP, area_x_mm: null, area_y_mm: null };
    show();
    expect(screen.getByText(/drawn in the middle of the tablet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Gear" })).toHaveAttribute("href", "/gear");
  });

  it("colours only the spots I miss clearly more often than usual, and says so when none stands out (#199)", () => {
    const { unmount } = show();
    expect(screen.getByText(/where you miss your aim clearly more often than your usual 4\.0%/)).toBeInTheDocument();
    unmount();
    q.spots = { x: [100, 400], y: [80, 300], heat: [0.1, 0.2], ratio: [1.3, 1.4] }; // only what chance can colour
    show();
    expect(screen.getByText(/No spot stands out/)).toBeInTheDocument();
  });

  it("says what it leaves out: the notes of streams, the tapping's misses and plays far above my level (#199)", () => {
    show();
    const said = screen.getByText(/Left out:/);
    expect(said).toHaveTextContent("1,204 notes of streams after their first");
    expect(said).toHaveTextContent("87 misses of the tapping");
    expect(said).toHaveTextContent("2 plays more than 1.5★ above your level (5.20★)");
  });
});

describe("The heat map's drawing", () => {
  it("is a grid of small grey hexagons big enough to see, the hexagon of a miss pink, the pinker the hotter its spot, and no other colour (#199)", () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
    const view = tabletView({ ...SETUP } as Schemas["SetupModel"]);
    const data = {
      kind: "misses", average: 0.04, notes: 5000, misses: 200, plays: 12, level: 5, above_level: 1.5,
      left_out: { stream_notes: 0, tapping_misses: 0, hard_plays: 0 },
      x: [100, 102, 400], y: [80, 81, 300], heat: [0.9, 0.7, 0.2], ratio: [2.6, 2.2, 1.4],
    } as Schemas["AimHeat"];
    const { container } = render(<TabletHeat view={view} data={data} what="notes" />);
    const theme = chartTheme(true);
    const grid = container.querySelector(`path[fill="${hexTone(0, theme)}"]`);
    const d = grid?.getAttribute("d") ?? "";
    expect(d.match(/M/g)?.length).toBeGreaterThan(400); // small cells all over the playfield
    // but each at least 4 px across on the screen, even on a small tablet area
    const scale = Number(/scale\(([\d.]+)/.exec(grid?.parentElement?.getAttribute("transform") ?? "")?.[1]);
    const xs = d.slice(1, d.indexOf("Z")).split("L").map((c) => Number(c.split(",")[0]));
    expect((Math.max(...xs) - Math.min(...xs)) * scale).toBeGreaterThanOrEqual(4);
    const hot = [...container.querySelectorAll(".tablet-heat__hot")];
    expect(hot).toHaveLength(2); // the two misses close together share a hexagon
    expect(hot.map((h) => h.getAttribute("fill"))).toEqual([hexTone(0.2, theme), hexTone(0.9, theme)]);
    expect(hot[1].textContent).toBe("2 misses here, 2.6× your usual rate");
  });
});
