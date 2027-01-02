/**
 * Behaviour: Aim lets its charts and numbers speak: no sentence under them says it again, and what the map's colour means
 * waits behind its "?" (#211). A failing test here means the app broke a rule: fix the code, not the test (see
 * "Behaviour tests" in AGENTS.md).
 */
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Schemas } from "../api/client";
import AimPage from "../pages/AimPage";

const q = vi.hoisted(() => ({ jumps: 3000 }));

vi.mock("../lib/theme", () => ({ useTheme: () => ({ dark: true }) }));
vi.mock("../charts/Chart", () => ({ Chart: () => null }));
vi.mock("../components/Clicks", () => ({ ClicksView: () => null }));
vi.mock("../api/queries", () => {
  const group = (miss_rate: number) => ({ miss_rate, misses: Math.round(q.jumps * miss_rate), objects: q.jumps, along: 0.01 });
  const aim = () => ({
    kpis: { jump_miss_rate: 0.027, near_miss_share: 0.4, jump_along_pct: -0.8 },
    worst_quadrant: null,
    quadrants: [],
    distances: [{ bin: "1-2", ...group(0.02) }, { bin: "2-4", ...group(0.02) }, { bin: "4+", ...group(0.08) }],
    directions: [{ direction: "left", ...group(0.027) }, { direction: "right", ...group(0.027) }],
    angles: [{ bin: "medium", ...group(0.027) }, { bin: "sharp (<60°)", ...group(0.027) }],
  });
  return {
    useAim: () => ({ data: aim(), isLoading: false, error: null }),
    useAimHeat: () => ({
      data: {
        kind: "misses", average: 0.024, notes: 5000, misses: 120, plays: 12, level: 5.2, above_level: 1.5,
        left_out: { stream_notes: 0, tapping_misses: 0, hard_plays: 38 }, x: [100], y: [80], heat: [0.9], ratio: [2.4],
      } satisfies Schemas["AimHeat"],
    }),
    useSetup: () => ({ data: { device: "tablet", screen_w_px: 1920, screen_h_px: 1080, area_w_mm: 58, area_h_mm: 45, area_x_mm: 76, area_y_mm: 47.5, tablet_w_mm: 152, tablet_h_mm: 95 } }),
    useAnalysedReplays: () => ({ data: [] }),
    useClicks: () => ({ data: { view: "screen", enough: true, plays: 12, x: [0], y: [0], hit: [true], summary: { mean_r: [0, 0] } } }),
  };
});
vi.mock("../lib/clicks", async (original) => ({ ...(await original<object>()), clicksCaption: () => "" }));

const show = () => render(<MemoryRouter><AimPage /></MemoryRouter>);

beforeEach(() => {
  q.jumps = 3000;
});

describe("Aim (#211)", () => {
  it("names my weakest jumps in the answer, without a sentence under it or its numbers", () => {
    const { container } = show();
    expect(container.querySelector(".answer")).toHaveTextContent("8.0% of long jumps missed");
    expect(container.querySelector(".answer__note")).toBeNull();
    expect(container.querySelector(".side-number__note")).toBeNull();
  });

  it("writes no verdict under the jump charts and the clicks", () => {
    show();
    expect(screen.queryByText(/weak spot|stands out|as often as usual|neither short nor past|Your average click|Your misses/)).toBeNull();
  });

  it("says what pink means behind the map's \"?\" only", () => {
    show();
    const hint = within(screen.getByRole("heading", { name: /^Where you miss on your tablet/ })).getByRole("note");
    expect(hint.getAttribute("aria-label")).toMatch(/Pink is where you miss your aim clearly more often than your usual 2\.4%/);
    expect(screen.queryAllByText(/pink/i).filter((e) => !e.closest(".hint"))).toEqual([]);
  });

  it("counts the map's misses, and what it leaves out, behind the \"?\" only", () => {
    show();
    const hint = within(screen.getByRole("heading", { name: /^Where you miss on your tablet/ })).getByRole("note");
    expect(hint.getAttribute("aria-label")).toMatch(/120 aim misses of 5,000 notes counted\. Left out: 38 plays more than 1\.5★ above your level/);
    expect(screen.queryAllByText(/counted|Left out/).filter((e) => !e.closest(".hint"))).toEqual([]);
  });

  it("still tells me when there are too few jumps to compare", () => {
    q.jumps = 5;
    show();
    expect(screen.getByText("Not enough jumps yet to compare the distances.")).toBeInTheDocument();
  });
});
