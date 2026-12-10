/**
 * Behaviour: switching the rating engine. A failing test here means the app broke a rule: fix the code, not the test
 * (see "Behaviour tests" in AGENTS.md).
 */
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AnalysisLock, RATINGS_COVER_MS } from "../components/AnalysisLock";

const state: { ratings: unknown } = { ratings: undefined };

vi.mock("../api/jobs", () => ({ useJobs: () => ({ jobs: { ratings: state.ratings } }) }));

const recalculation = (status: string) => ({
  id: "r1",
  kind: "ratings",
  status,
  progress: null,
  message: "Recalculating your skills",
  created_at: new Date().toISOString(),
  result: status === "succeeded" ? { engine: "irt" } : null,
});

describe("Switching the rating engine", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    state.ratings = undefined;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("covers the app until my skills are recalculated with it, then lets me in again (#157)", () => {
    state.ratings = recalculation("running");
    const { rerender } = render(<AnalysisLock />);
    act(() => {
      vi.advanceTimersByTime(RATINGS_COVER_MS);
    });
    expect(screen.getByRole("dialog", { name: "Recalculating your skills" })).toHaveAttribute("open");
    state.ratings = recalculation("succeeded");
    rerender(<AnalysisLock />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("doesn't flash the cover when the skills are recalculated at once (#157)", () => {
    state.ratings = recalculation("running");
    const { rerender } = render(<AnalysisLock />);
    expect(screen.queryByRole("dialog")).toBeNull();
    state.ratings = recalculation("succeeded");
    rerender(<AnalysisLock />);
    act(() => {
      vi.advanceTimersByTime(RATINGS_COVER_MS * 2);
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
