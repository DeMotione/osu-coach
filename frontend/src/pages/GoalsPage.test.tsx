import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";

import type { Schemas } from "../api/client";
import { isoDay } from "../lib/format";
import GoalsPage from "./GoalsPage";

type Goal = Schemas["GoalOut"];
type Goals = Schemas["GoalsOut"];

const skill = (key: string, label: string, score: number, value: number, unit: Goal["unit"] = "stars") => ({ key, label, score, value, unit });
const goal = (extra: Partial<Goal> = {}): Goal => ({
  id: "g1", skill: "aim", label: "Jumps", start: 7.6, target: 8.1, created: isoDay(-1), deadline: isoDay(28), done: null, current: 7.58, progress: 0, left: 0.52,
  days_left: 28, state: "on track", score_source: "experimental", unit: "stars", paused_reason: null, ...extra,
});
const line = (g: Goal) => ({ goal_id: g.id, skill: g.skill, label: g.label, unit: g.unit, points: [], target: [] });

const api = vi.hoisted(() => ({ goals: undefined as unknown, add: vi.fn(), remove: vi.fn(), plan: vi.fn() }));

/** A mutation as the page uses it: mutate with callbacks, mutateAsync. */
const mutation = (fn: (v: never) => Promise<unknown>) => ({
  isPending: false,
  isError: false,
  mutateAsync: fn,
  mutate: (v: never, on?: { onSuccess?: () => void; onError?: (e: unknown) => void }) => void fn(v).then(() => on?.onSuccess?.(), (e: unknown) => on?.onError?.(e)),
});

vi.mock("../api/queries", () => ({
  useGoals: () => ({ isPending: false, error: null, data: api.goals }),
  useAddGoal: () => mutation(api.add),
  useRemoveGoal: () => mutation(api.remove),
  useAddPlan: () => mutation(api.plan),
}));
vi.mock("../charts/Chart", () => ({ Chart: ({ label }: { label: string }) => <div role="img" aria-label={label} /> }));
vi.mock("../lib/theme", () => ({ useTheme: () => ({ dark: true }) }));

function serve(extra: Partial<Goals> = {}) {
  const open = extra.open ?? [goal()];
  api.goals = {
    has_profile: true, open, done: [], behind: 0, suggested: [], weak_without_goal: [],
    skills: [skill("aim", "Jumps", 60, 7.58), skill("accuracy", "Accuracy", 40, 6.29), skill("speed", "Tapping speed", 70, 8.57)],
    history: open.filter((g) => g.state !== "paused").map(line), ...extra,
  } satisfies Goals;
}

const Address = () => <output data-testid="address">{useLocation().search}</output>;
const show = (at = "/goals") => render(<MemoryRouter initialEntries={[at]}><GoalsPage /><Address /></MemoryRouter>);
const dialog = () => screen.getByRole("dialog", { name: "Add a goal" });

beforeEach(() => {
  vi.resetAllMocks();
  for (const fn of [api.add, api.remove, api.plan]) fn.mockResolvedValue({});
  serve();
});

it("answers first how many days are left, and for which goals", () => {
  serve({ open: [goal(), goal({ id: "g2", skill: "accuracy", label: "Accuracy", target: 6.8 }), goal({ id: "g3", skill: "speed", label: "Tapping speed", days_left: 40 })] });
  const { container } = show();
  expect(container.querySelector(".answer__line")).toHaveTextContent("28 days until your next goal");
  expect(container.querySelector(".answer__note")).toHaveTextContent(/^Jumps to 8\.1 stars and Accuracy to 6\.8 stars, by /);
});

it("shows the state the server gives each goal, and why a paused one isn't followed", () => {
  serve({
    open: [
      goal({ state: "behind" }),
      goal({ id: "g2", state: "overdue", days_left: -3 }),
      goal({ id: "g3", state: "no data", current: null, left: null }),
      goal({ id: "g4", state: "paused", current: null, left: null, progress: null, paused_reason: "old_scale", score_source: "legacy" }),
    ],
    done: [goal({ id: "g5", state: "done", done: isoDay(), progress: 1 })],
  });
  show();
  const rows = screen.getAllByRole("row").slice(1);
  expect(rows).toHaveLength(5);
  ["Behind", "Overdue", "No data", "Paused", "Reached"].forEach((word, i) => expect(within(rows[i]).getByText(word)).toBeInTheDocument());
  expect(rows[1]).toHaveTextContent("3 days overdue");
  expect(rows[3]).toHaveTextContent("Set on the previous rating scale");
  expect(within(rows[3]).queryByRole("button", { pressed: false })).toBeNull(); // no line in the chart to show
  expect(within(rows[4]).queryByRole("button", { name: /Remove/ })).toBeNull();
});

it("shows only the clicked goal's line, and all of them after another click", () => {
  show();
  const pick = () => screen.getByRole("button", { name: /^Jumps/ });
  fireEvent.click(pick());
  expect(pick()).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(pick());
  expect(pick()).toHaveAttribute("aria-pressed", "false");
});

it("removes a goal at once, and Undo adds it again with the same target and date", async () => {
  show();
  fireEvent.click(screen.getByRole("button", { name: "Remove the goal for Jumps" }));
  expect(api.remove).toHaveBeenCalledWith("g1");
  fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
  expect(api.add).toHaveBeenCalledWith({ skill: "aim", target: 8.1, deadline: isoDay(28) });
  await waitFor(() => expect(screen.queryByText(/Removed your goal/)).toBeNull());
});

it("says so when Undo fails, or can't work", async () => {
  api.add.mockRejectedValue(new Error("The server is busy."));
  show();
  fireEvent.click(screen.getByRole("button", { name: "Remove the goal for Jumps" }));
  fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
  expect(await screen.findByText("Your goal for Jumps couldn't be added again. The server is busy.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
});

it("offers no Undo for a goal whose date is over", async () => {
  serve({ open: [goal({ state: "overdue", days_left: -3 })] });
  show();
  fireEvent.click(screen.getByRole("button", { name: "Remove the goal for Jumps" }));
  expect(await screen.findByText(/Its date is over, so it can't be added again/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
});

it("opens on the weakest skill without a goal, 4 weeks from now", () => {
  show();
  fireEvent.click(screen.getByRole("button", { name: "Add goal" }));
  expect(within(dialog()).getByRole("button", { name: /^Accuracy/ })).toHaveAttribute("aria-pressed", "true");
  expect(within(dialog()).getByRole("button", { name: "4 weeks" })).toHaveAttribute("aria-pressed", "true");
  expect(within(dialog()).getByText("0.51 stars to go, about 0.13 stars a week.")).toBeInTheDocument();
  fireEvent.click(within(dialog()).getByRole("button", { name: "Add goal" }));
  expect(api.remove).not.toHaveBeenCalled();
  expect(api.add).toHaveBeenCalledWith({ skill: "accuracy", target: 6.8, deadline: isoDay(28) });
});

it("takes no target at or below the level now", () => {
  show("/goals?add=accuracy");
  fireEvent.change(within(dialog()).getByRole("spinbutton"), { target: { value: "5" } });
  expect(within(dialog()).getByText("Choose a target above 6.29, your level in accuracy now.")).toBeInTheDocument();
  expect(within(dialog()).getByRole("button", { name: "Add goal" })).toBeDisabled();
});

it("opens with the skill in the address, and takes it out of there when it closes", () => {
  show("/goals?add=speed");
  expect(within(dialog()).getByRole("button", { name: /^Tapping speed/ })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByTestId("address")).toHaveTextContent(/^$/);
});

const change = async () => {
  show("/goals?add=aim");
  fireEvent.change(within(dialog()).getByRole("spinbutton"), { target: { value: "8.5" } });
  await act(async () => fireEvent.click(within(dialog()).getByRole("button", { name: "Change goal" })));
};
const calls = () => [...api.remove.mock.calls.map((c) => ["remove", c[0] as unknown]), ...api.add.mock.calls.map((c) => ["add", (c[0] as { target: number }).target])];

it("changes a goal: the old one goes, the new one comes", async () => {
  await change();
  expect(calls()).toEqual([["remove", "g1"], ["add", 8.5]]);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("puts the old goal back when the new one can't be added, and says so", async () => {
  api.add.mockRejectedValueOnce(new Error("No."));
  await change();
  expect(calls()).toEqual([["remove", "g1"], ["add", 8.5], ["add", 8.1]]);
  expect(within(dialog()).getByRole("alert")).toHaveTextContent(/No\. Your goal for Jumps, 8\.1 stars by .* is back as it was/);
});

it("never loses a goal silently: it says when the old one couldn't be put back", async () => {
  api.add.mockRejectedValue(new Error("No."));
  await change();
  expect(within(dialog()).getByRole("alert")).toHaveTextContent(/8\.1 stars by .* couldn't be put back either/);
});

it("adds nothing when the old goal couldn't be removed", async () => {
  api.remove.mockRejectedValue(new Error("Offline."));
  await change();
  expect(api.add).not.toHaveBeenCalled();
  expect(within(dialog()).getByRole("alert")).toHaveTextContent("Offline.");
});

it("says what to do without goals, and leaves the chart out", () => {
  serve({ open: [], history: [], suggested: [{ skill: "accuracy", label: "Accuracy", current: 6.29, target: 6.8, unit: "stars" }], weak_without_goal: [skill("accuracy", "Accuracy", 40, 6.29)] });
  show();
  expect(screen.getByText("No open goals yet")).toBeInTheDocument();
  expect(screen.queryByRole("img", { name: /day by day/ })).toBeNull();
  expect(screen.getByText("Still below your level and without a goal: Accuracy.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Make this plan" }));
  expect(api.plan).toHaveBeenCalled();
});

it("sends you to Replays before anything is analysed", () => {
  serve({ has_profile: false, open: [], history: [], skills: [] });
  show();
  expect(screen.getByRole("button", { name: "Add goal" })).toBeDisabled();
  expect(screen.getByRole("link", { name: "Go to Replays" })).toBeInTheDocument();
});

it("counts in scores with Comfort Score", () => {
  serve({ open: [goal({ unit: "score", start: 52, target: 60, current: 54, left: 6, progress: 0.25 })], skills: [skill("aim", "Jumps", 54, 54, "score"), skill("speed", "Tapping speed", 100, 100, "score")] });
  show("/goals?add=aim");
  expect(screen.getByText("25% of the way, 6 points to go")).toBeInTheDocument();
  expect(within(dialog()).getByText("10 points to go, about 2.5 points a week.")).toBeInTheDocument();
  expect(within(dialog()).getByRole("button", { name: /^Tapping speed/ })).toBeDisabled();
});
