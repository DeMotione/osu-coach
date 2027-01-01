import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";

import type { Schemas } from "../api/client";
import GoalsPage from "../pages/GoalsPage";

/** A reached goal can be celebrated and removed (#231): it used to stay in the list for good. */

const remove = vi.hoisted(() => vi.fn());
const goal: Schemas["GoalOut"] = {
  id: "g1", skill: "stamina", label: "Stamina", start: 6.5, target: 7.1, created: "2026-11-20", deadline: "2026-12-20", done: "2026-11-26", current: 6.9, progress: 1, left: 0,
  days_left: -11, state: "done", score_source: "experimental", unit: "stars", paused_reason: null,
};
const goals: Schemas["GoalsOut"] = {
  has_profile: true, open: [], done: [goal], behind: 0, suggested: [], weak_without_goal: [],
  skills: [{ key: "stamina", label: "Stamina", score: 60, value: 6.9, unit: "stars" }],
  history: [{ goal_id: "g1", skill: "stamina", label: "Stamina", unit: "stars", points: [{ day: "2026-11-22", score: 6.7 }, { day: "2026-11-24", score: 6.9 }], target: [] }],
};

vi.mock("../api/queries", () => {
  const idle = { isPending: false, isError: false, mutate: vi.fn(), mutateAsync: vi.fn() };
  return {
    useGoals: () => ({ isPending: false, error: null, data: goals }),
    useAddGoal: () => idle,
    useAddPlan: () => idle,
    useRemoveGoal: () => ({ ...idle, mutate: remove }),
  };
});
vi.mock("../charts/Chart", () => ({ Chart: () => null }));
vi.mock("../lib/theme", () => ({ useTheme: () => ({ dark: true }) }));

beforeEach(() => {
  remove.mockReset();
  render(<MemoryRouter><GoalsPage /></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: "Celebrate your goal for Stamina" }));
});

it("shows how I got there day by day, then the girl with confetti, by itself (#231)", async () => {
  expect(within(screen.getByRole("dialog", { name: "How you got there" })).getByText("20 Nov 2026")).toBeInTheDocument();
  expect(screen.queryByRole("img", { name: /confetti/ })).toBeNull();
  const party = await screen.findByRole("dialog", { name: "You did it!" }, { timeout: 5000 });
  expect(within(party).getByRole("img", { name: /confetti/ })).toBeInTheDocument();
  expect(within(party).getByText("Stamina went from 6.5 to 7.1 stars in 6 days, 24 days early.")).toBeInTheDocument();
});

it("lets me skip the animation (#231)", () => {
  fireEvent.click(screen.getByRole("button", { name: "Skip" }));
  expect(within(screen.getByRole("dialog", { name: "You did it!" })).getByRole("img", { name: /confetti/ })).toBeInTheDocument();
});

it("removes the goal only when I say so (#231)", () => {
  fireEvent.click(screen.getByRole("button", { name: "Skip" }));
  fireEvent.click(screen.getByRole("button", { name: "Keep it" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(remove).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Celebrate your goal for Stamina" }));
  fireEvent.click(screen.getByRole("button", { name: "Skip" }));
  fireEvent.click(screen.getByRole("button", { name: "Remove goal" }));
  expect(remove.mock.calls[0][0]).toBe("g1");
  expect(screen.queryByRole("dialog")).toBeNull();
});
