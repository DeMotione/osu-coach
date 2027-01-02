/**
 * Behaviour: Replays, Tapping, Sliders & Reading, Practice, Goals and Gear let their charts, tables and drawings speak: no sentence
 * says them again (#211). What is missing or wrong is still said. A failing test here means the app broke a rule: fix
 * the code, not the test (see "Behaviour tests" in AGENTS.md).
 */
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Schemas } from "../api/client";
import { ExportPanel } from "../components/ExportPanel";
import { isoDay } from "../lib/format";
import GoalsPage from "../pages/GoalsPage";
import ReplaysPage from "../pages/ReplaysPage";
import SetupTipsPage from "../pages/SetupTipsPage";
import SlidersReadingPage from "../pages/SlidersReadingPage";
import TappingPage from "../pages/TappingPage";

const q = vi.hoisted(() => ({ setup: {} as Record<string, unknown>, speed: 11, data: {} as Record<string, unknown> }));

vi.mock("../lib/theme", () => ({ useTheme: () => ({ dark: true }) }));
vi.mock("../charts/Chart", () => ({ Chart: () => null }));
vi.mock("../api/jobs", () => ({
  useJob: () => ({ job: undefined, running: false, error: null, run: vi.fn(), cancel: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("../api/queries", () => {
  const data = (name: string) => () => ({ data: q.data[name], isPending: false, isLoading: false, error: null });
  const action = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false, isError: false, isSuccess: false, error: null });
  return {
    useTapping: data("tapping"), useSettings: data("settings"), useOverview: data("overview"), useSlidersReading: data("sliders"),
    useGoals: data("goals"), useSetupTips: data("tips"), useLibrary: data("library"), useInstalls: data("installs"), useSelection: data("none"),
    useAnalysisStatus: data("none"), useAnalysedReplays: data("none"), useUpload: () => ({ upload: vi.fn() }), usePatchSettings: action, useForgetFiles: action,
    useSetup: () => ({ data: q.setup }), useExportPreview: data("none"),
    useMeta: () => ({ data: { lazer_found: true, date_choices: [{ key: "all", label: "Any time" }], latest_choices: [500] } }),
    useAddGoal: action, useRemoveGoal: action, useAddPlan: action, useSaveSetup: action, useMergeStable: action,
  };
});

const keys: Schemas["KeyGroup"] = { presses: 4000, shares: [{ key: "K1", share: 0.5 }, { key: "K2", share: 0.5 }], hold_ms: 70 };
const row = (bpm: number, ur: number, weak = false) => ({
  bpm, objects: 900, tap_miss_rate: 0.01, speed_aim_rate: 0.01, ur, ur_best: ur, ur_plays: 9, ur_trend: 110, weak,
});
const tapping = {
  kpis: { ur: 120, ur_single: 110, ur_streams: 130, three_hundred_rate_single: 0.9, alternation_in_streams: 0.95 },
  timing: { centers: [0], n300: [10], n100: [0], n50: [0], total: 10, mean: 0, share300: 1, share100: 0, share50: 0 },
  keys: { streams: keys, other: keys, chatter_per_1000: 0 },
  stream_speed: { rows: [row(90, 108), row(130, 190, true), row(140, 185, true)], comfort_bpm: 180, limit_bpm: 220 },
  streams_over_time: null,
  fall_behind: {
    available: true, start_note: 12, start_seconds: 0.9, bpm: 192, base_ms: 18, growth_ms: 20, last_note: 81, comfort_notes: 32,
    practice_notes: null, streams: 60, curves: [], by_speed: ["90\u2013119 BPM", "120\u2013149 BPM", "150\u2013179 BPM"].map((group) => ({ group, note: 1, median: 9, pct: 14, n: 90, streams: 9 })), worst_speed: "120\u2013149 BPM",
    by_speed_groups: [{ group: "120\u2013149 BPM", first: 14, last: 61, notes: 29 }],
  },
};
const cell = (speed: number, n: number, head: number) => ({ length: 1, speed, n, head, broke: 0 });
const sliders = () => ({
  kpis: { head_miss_rate: 0.03, end_miss_rate: 0.05, break_rate: 0.02, sliders: 3300 },
  breaks: [],
  reading: {
    dense_miss_rate: 0.03, dense_threshold: 5, sparse_miss_rate: 0.02, miss_after_miss_ratio: 2, end_miss_share: 0.2, end_object_share: 0.2,
  },
  ar_misses: [{ ar: 9, miss_rate: 0.02, objects: 20_000 }, { ar: 10.5, miss_rate: 0.09, objects: 900 }],
  hits_by_ar: [],
  slider_misses: { length_top: 8, speed_top: 11, cells: [cell(3, 3000, 20), cell(q.speed, 300, 40)] },
});
const goal = {
  id: "g1", skill: "aim", label: "Jumps", start: 7.6, target: 8.1, created: isoDay(-1), deadline: isoDay(28), done: null, current: 7.58,
  progress: 0, left: 0.52, days_left: 28, state: "on track", score_source: "experimental", unit: "stars", paused_reason: null,
};
const goals = {
  has_profile: true, open: [goal], done: [], behind: 0, suggested: [], weak_without_goal: [],
  skills: [{ key: "aim", label: "Jumps", score: 60, value: 7.58, unit: "stars" }],
  history: [{ goal_id: "g1", skill: "aim", label: "Jumps", unit: "stars", points: [], target: [] }],
};
const SETUP = {
  device: "tablet", handedness: "right", client: "lazer", area_w_mm: 56, area_h_mm: 44, area_x_mm: 76, area_y_mm: 47.5, tablet_w_mm: 152, tablet_h_mm: 95,
  screen_w_px: 1920, screen_h_px: 1080, keyboard: "sayo", sayo_stroke_mm: 4, sayo_trigger_mm: 0.5, sayo_release_mm: 0.3, sayo_rt: true,
  sayo_rt_trigger_mm: 0.3, sayo_rt_release_mm: 0.3, sayo_full_stroke: true,
};

const show = (page: ReactNode) => render(<MemoryRouter>{page}</MemoryRouter>).container;

beforeEach(() => {
  q.setup = { ...SETUP };
  q.speed = 11;
  q.data = { tapping, sliders: sliders(), goals, tips: { advice: [] }, overview: { stamina: [] } };
});

describe("no sentence repeats what is drawn (#211)", () => {
  it("Tapping: the speeds my streams wobble at and where my stamina gives in are in the charts only", () => {
    const page = show(<TappingPage />);
    expect(page).not.toHaveTextContent(/Your streams wobble|Your best control is at|Practise streams at/);
    expect(screen.getByText("Your stamina gives in here")).toBeInTheDocument(); // the legend names the line
    expect(page).not.toHaveTextContent(/Your stamina gives in after|Your taps drift/);
    fireEvent.click(screen.getByText("By speed"));
    expect(screen.getByText(/gives in most/)).toBeInTheDocument(); // the legend marks the speed
    expect(page).not.toHaveTextContent(/Your stamina gives in most|your error grows|Practise long streams/);
  });

  it("Sliders & Reading: my weak sliders and approach rates are the red bars, and the answer names the sliders", () => {
    const page = show(<SlidersReadingPage />);
    expect(page.querySelector(".answer")).toHaveTextContent("13% of fast sliders missed");
    expect(page.querySelector(".answer__note")).toBeNull();
    expect(page).not.toHaveTextContent(/are your weak spot|At AR 10.5 you miss|Practise reading|missed at the head/);
  });

  it("Sliders & Reading: the answer still says which sliders when they are neither fast nor slow", () => {
    q.speed = 7;
    q.data.sliders = sliders();
    expect(show(<SlidersReadingPage />).querySelector(".answer")).toHaveTextContent("13% of sliders at speed 7 missed");
  });

  it("the maps to send: no text on how they get into osu!", () => {
    for (const preferred of ["lazer", "stable"] as const)
      expect(show(<ExportPanel maps={[]} name="n" preferred={preferred} title="Get the maps into osu!" sub="" />)).not.toHaveTextContent(/osu! coach downloads/);
  });

  it("Goals: the table says which goals are next; how a dot is counted is behind the chart's \"?\"", () => {
    const page = show(<GoalsPage />);
    expect(page.querySelector(".answer__line")).toHaveTextContent("28 days until your next goal");
    expect(page.querySelector(".answer__note")).toBeNull();
    expect(screen.queryAllByText(/6 days before/).filter((e) => !e.closest(".hint"))).toEqual([]);
    expect(screen.queryAllByText(/Click a goal to see|opens Practice/).filter((e) => !e.closest(".hint"))).toEqual([]);
  });

  it("Replays: the two steps are a name and a number, without a question", () => {
    q.data.settings = {
      client: "lazer", folders: "", source_mode: "library", skipped_installs: [], player: "me", latest: 500, date_range: "all", replay_set: "all",
      auto_analyse: false, download_maps: true,
    };
    q.data.library = { scanned: true, replays: 12, files: [], sources: [], players: [{ name: "me", replays: 12 }] };
    q.data.installs = [];
    const page = show(<ReplaysPage />);
    expect(screen.getByRole("heading", { name: /Find replays/ })).toBeInTheDocument();
    expect(page).not.toHaveTextContent(/Where should I look|Which plays should count/);
  });

  it("Gear: nothing under the drawings when my setup is complete, and what is wrong or missing when it isn't", () => {
    const notes = (page: HTMLElement) => [...page.querySelectorAll(".gear__half .gear__note")].map((e) => e.textContent).filter(Boolean);
    expect(notes(show(<SetupTipsPage />))).toEqual([]);
    q.setup = { ...SETUP, area_x_mm: null, area_y_mm: null, sayo_full_stroke: false };
    expect(notes(show(<SetupTipsPage />))).toEqual([
      "Fill in X and Y to see where it lies.", "Fill in RT Upper Bound and RT Lower Bound to see where rapid trigger works.",
    ]);
  });
});
