/**
 * Behaviour: each jump chart on Aim shows at a glance where I miss most and least: its highest is always red and its
 * lowest always green, however near my average they are (#211). A failing test here means the app broke a rule: fix the
 * code, not the test (see "Behaviour tests" in AGENTS.md).
 */
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { C, type ChartTheme } from "../charts/palette";
import AimPage from "../pages/AimPage";

interface Drawn { baseOption: { series: { data: { itemStyle: { color: string } }[] }[] } }

const q = vi.hoisted(() => ({
  jumps: 50_000,
  directions: [["left", 0.034], ["right", 0.03], ["up", 0.024], ["up-right", 0.021]] as [string, number][],
  charts: {} as Record<string, (t: unknown) => unknown>,
}));

vi.mock("../charts/Chart", () => ({
  Chart: ({ build, label }: { build: (t: unknown) => unknown; label: string }) => {
    q.charts[label.split(".")[0]] = build;
    return null;
  },
}));
vi.mock("../api/queries", () => {
  const group = (miss_rate: number) => ({ miss_rate, misses: Math.round(q.jumps * miss_rate), objects: q.jumps, along: 0 });
  const none = () => ({ data: undefined, error: null });
  return {
    useAim: () => ({
      data: {
        kpis: { jump_miss_rate: 0.027, near_miss_share: 0.4, jump_along_pct: 0 },
        quadrants: [],
        distances: [{ bin: "1-2", ...group(0.026) }, { bin: "2-3", ...group(0.024) }, { bin: "4+", ...group(0.029) }],
        directions: q.directions.map(([direction, rate]) => ({ direction, ...group(rate) })),
        angles: [{ bin: "sharp (<60°)", ...group(0.026) }, { bin: "medium", ...group(0.023) }, { bin: "wide (>120°)", ...group(0.032) }],
      },
      isLoading: false,
      error: null,
    }),
    useAimHeat: none, useAimOverUnder: none, useSetup: none, useClicks: none,
    useAnalysedReplays: () => ({ data: [] }),
  };
});

const theme = new Proxy({}, { get: () => "#808080" }) as ChartTheme;
const colours = (chart: string) => (q.charts[chart](theme) as Drawn).baseOption.series[0].data.map((d) => d.itemStyle.color);
const show = () => render(<MemoryRouter><AimPage /></MemoryRouter>).container;
const parts = (page: HTMLElement, standing: string) => [...page.querySelectorAll(`.wheel__part--${standing} tspan`)].map((e) => e.textContent);

beforeEach(() => {
  q.jumps = 50_000;
  q.directions = [["left", 0.034], ["right", 0.03], ["up", 0.024], ["up-right", 0.021]];
});

describe("the colours of the jump charts (#211)", () => {
  it("paint the direction I miss most red and the one I miss least green", () => {
    const page = show();
    expect(parts(page, "worse")).toEqual(["Left"]);
    expect(parts(page, "better")).toEqual(["Up-right"]);
  });

  it("do the same for the angles and the distances", () => {
    show();
    expect(colours("Missed by angle between jumps")).toEqual([C.muted, C.good, C.bad]);
    expect(colours("Missed by jump distance")).toEqual([C.muted, C.good, C.bad]);
  });

  it("don't make a small difference a weak spot to practise", () => {
    show();
    expect(screen.queryByText("Practise this")).toBeNull();
  });

  it("leave out what has no highest: too few jumps, or the same everywhere", () => {
    q.directions = [["left", 0.027], ["right", 0.027]];
    expect(parts(show(), "worse")).toEqual([]);
    q.jumps = 5;
    q.directions = [["up", 0.4], ["down", 0.2]];
    expect(parts(show(), "worse")).toEqual([]);
  });
});
