/**
 * Behaviour: Progress says each thing once: how my skills moved stands in a calm note, the rest is in the charts, the
 * numbers and behind a "?" (#211). A failing test here means the app broke a rule: fix the code, not the test (see
 * "Behaviour tests" in AGENTS.md).
 */
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ProgressPage from "../pages/ProgressPage";

const q = vi.hoisted(() => ({ few: false }));

vi.mock("../lib/theme", () => ({ useTheme: () => ({ dark: true }) }));
vi.mock("../charts/Chart", () => ({ Chart: () => null }));
vi.mock("../api/queries", () => {
  const none = { data: undefined, error: null, isPending: false, isPlaceholderData: false, refetch: () => undefined };
  const level = (stars: number) => ({ stars, low: null, high: null });
  const week = (key: string, aim: number, speed: number) => ({
    key, plays: 30, maps: 20, new_maps: 5, minutes: 60, comfort_stars: 6, avg_stars: 6, max_stars_passed: 7, max_stars_passed_map: null,
    max_stars_fc: 6, accuracy: 0.95, misses_per_100: 1, ur: 90, stream_bpm: 180, few_plays: false, skills: {},
    star_levels: { aim: level(aim), speed: level(speed) },
  });
  const days = ["2026-11-10", "2026-12-15", "2026-12-29"].map((key) => ({ ...week(key, 7, 7), key }));
  return {
    useSettings: () => none,
    useMeta: () => ({ ...none, data: { skills: [{ key: "aim", label: "Jumps" }, { key: "speed", label: "Tapping speed" }] } }),
    useProgressPlayers: () => ({ ...none, data: [{ name: "me", plays: 90 }] }),
    useProgressPlays: () => ({ ...none, data: [] }),
    useProgress: ({ period }: { period: string }) => {
      const weeks = [week("2026-W46", 6.9, 7.4), week("2026-W51", 7.5, 7.3), week("2026-W53", 7.2, 7.1)];
      weeks[2].few_plays = q.few;
      return { ...none, data: { player: "me", period, replays: "analysed", analysed_plays: 90, first_day: "2026-11-10", skill_reference_stars: 6, unit: "stars", rows: period === "day" ? days : weeks } };
    },
  };
});

const open = () => render(<MemoryRouter><ProgressPage /></MemoryRouter>);

beforeEach(() => {
  q.few = false;
});

describe("Progress (#211)", () => {
  it("says how the chosen skill moved in one note under the skills", () => {
    open();
    const note = screen.getByText(/Click a skill to look at it\./).closest(".alert") as HTMLElement;
    expect(note).toHaveClass("alert--info");
    expect(note).toHaveTextContent(/^Tapping speed fell by 0\.3 stars since the week of 9 Nov\. Your best week was 9 Nov, with 7\.4 stars\. Of all skills, Jumps rose most and Tapping speed fell most\. Click a skill to look at it\.$/);
  });

  it("keeps the newest week's dates behind its \"?\"", () => {
    open();
    const hint = within(screen.getByRole("heading", { name: /^(This|Newest) week/ })).getByRole("note");
    expect(hint.getAttribute("aria-label")).toMatch(/^28 Dec.* to 3 Jan.*the change since 14 .*20 Dec/);
    const said = screen.queryAllByText(/compared with|The small numbers/);
    expect(said.filter((e) => !e.closest(".hint"))).toEqual([]);
  });

  it("writes no sentence under the star rating and the calendar", () => {
    open();
    expect(screen.queryByText(/Your comfort level|days are since|You last played|You played today/)).toBeNull();
    const dashes = screen.queryAllByText(/Dashed lines/);
    expect(dashes.filter((e) => !e.closest(".hint"))).toEqual([]);
  });

  it("still warns me when the newest week has only a few plays", () => {
    q.few = true;
    open();
    expect(screen.getByText("Only a few plays that week, so the numbers are rough.")).toBeVisible();
  });
});
