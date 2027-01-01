/**
 * Behaviour: Overview and Detailed Map Analysis say each thing once: the charts and numbers speak for themselves, and
 * what to do stands out in a calm note (#211). A failing test here means the app broke a rule: fix the code, not the
 * test (see "Behaviour tests" in AGENTS.md).
 */
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";

import CheckPage from "../pages/CheckPage";
import OverviewPage from "../pages/OverviewPage";

const q = vi.hoisted(() => ({ isBest: false }));

vi.mock("../lib/theme", () => ({ useTheme: () => ({ dark: true }) }));
vi.mock("../charts/Chart", () => ({ Chart: () => null }));
vi.mock("../components/Clicks", () => ({ ClicksView: () => null }));
vi.mock("../components/ReplayPlayer", () => ({ ReplayView: () => null }));
vi.mock("../api/queries", () => {
  const skill = (key: string, label: string, stars: number, state: string, needs: string | null) => ({
    key, label, score: null, score_text: "", low_data: false, too_few_misses: false, n: 100, facts: [], needs, at_least: null,
    stars, stars_low: stars, stars_high: stars, state, natural: null, natural_unit: null,
  });
  const play = (path: string, isThis: boolean) => ({
    path, this: isThis, same_settings: true, played_at: "2026-12-01T18:00:00Z", mods_label: "NM", settings_label: "AR 9", bpm: 180,
    stars: 6.1, accuracy: 0.97, misses: 3, combo: 400, ur: 90, passed: true, path_exists: true,
  });
  const none = { data: undefined, error: null, isPending: false, isFetching: false, isError: false };
  return {
    useMeta: () => none,
    useSettings: () => none,
    useProgressPlayers: () => none,
    useProgress: () => none,
    useUpload: () => ({ upload: async () => [], error: null }),
    useOverview: () => ({
      ...none,
      data: {
        engine: "irt", engine_label: "Star Levels", sliders_scored: true,
        level: {
          stars: 6.7, detected: 6.7, override: false, recent_n: 238, band: 0.5, sigma: 0.5, replays: 1000, weighted_replays: 847.5,
          weights: [{ stars_off: 1, weight: 0.61 }, { stars_off: 1.5, weight: 0.14 }],
        },
        kpis: { play_minutes: 90, comfort_stars: 6, misses_per_100: 1.2, accuracy: 0.96 },
        skills: [
          skill("aim", "Jumps", 7.3, "measured", null),
          skill("accuracy", "Accuracy", 6.2, "measured", null),
          skill("sliders", "Sliders", 7.4, "untested", "play maps a bit above your level with plenty of sliders to find your limit"),
        ],
        compare: { comfort: 6, max_gap: 1, targets: [], default_target: null },
        miss_causes: [{ cause: "aim", share: 0.39, misses: 390 }, { cause: "late", share: 0.2, misses: 200 }],
        aim_split: { normal_ratio: 1, fast_ratio: 1.2 },
        few_data: [], stamina: [], strengths: [], weaknesses: [], sim_exact_share: 0.9, sim_agreement: 0.99,
      },
    }),
    useCheckReplays: () => ({
      ...none,
      data: { replays: [{ ...play("/a.osr", true), map: "Song", analysable: true, reason: null }], selected: "/a.osr", available: true, focus_md5: null },
    }),
    useCheckReport: () => ({
      ...none,
      data: {
        path: "/a.osr", events: [], clicks_screen: null, clicks_movement: null,
        summary: { player: "me", map: "Song", mods_label: "NM", client: "stable", sim_exact: true, rate: 1, misses: 3 },
        timing: { length_ms: 60000, time: [], error: [], result: [], trend: [], window_300: 30, top: 60, marks: [] },
        sections: [{
          start: "00:26:500", end: "00:29:860", seconds: 3.4, notes: 24, count: 3, pattern: "slider", first_event: "00:27:750", last_event: "00:29:079",
          reasons: [{ reason: "aim", label: "aim", count: 2 }, { reason: "no_tap", label: "no tap", count: 1 }],
        }],
        map_plays: {
          first: false, settings: "AR 9", same_settings_plays: 4, best_misses: 2, best_accuracy: 0.981, is_best: q.isBest, ur_median: 88,
          other_settings: 3, rows: [play("/a.osr", true), play("/b.osr", false)],
        },
      },
    }),
  };
});

const overview = () => render(<MemoryRouter><OverviewPage /></MemoryRouter>);
const check = () => render(<MemoryRouter initialEntries={["/check?path=/a.osr"]}><CheckPage /></MemoryRouter>);

describe("Overview (#211)", () => {
  it("says what to do with my skills, and which limit isn't found yet, in one note", () => {
    overview();
    const note = screen.getByText("Click a skill to make it your focus.").closest(".alert") as HTMLElement;
    expect(note).toHaveClass("alert--info");
    expect(within(note).getByText("Sliders:").closest("li")).toHaveTextContent("Sliders: 7.4 SR+, limit not found yet.");
  });

  it("doesn't write out again what the charts show", () => {
    overview();
    expect(screen.getByRole("heading", { name: "How much each map counts towards your skills" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "What went wrong, in % of your misses" })).toBeInTheDocument();
    expect(screen.queryByText(/say the most about you|warm-up|of your misses are|expected means/)).toBeNull();
  });
});

describe("Detailed Map Analysis (#211)", () => {
  it("shows my plays of the map, then the timing, then the parts to practise", () => {
    check();
    const titles = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent ?? "");
    const at = ["All your plays of this map", "Timing through the map", "Parts to practise"].map((t) => titles.findIndex((x) => x.startsWith(t)));
    expect(at[0]).toBeGreaterThanOrEqual(0);
    expect(at).toEqual([at[0], at[0] + 1, at[0] + 2]);
  });

  it.each([
    [false, "Best of 5 with these settings: 2 misses, 98.10%"],
    [true, "Your best of 5 plays with these settings."],
  ])("compares the play in one short line (my best: %s)", (isBest, line) => {
    q.isBest = isBest;
    check();
    expect(screen.getByText(line)).toBeInTheDocument();
  });
});
