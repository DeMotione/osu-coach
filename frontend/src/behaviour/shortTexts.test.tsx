/**
 * Behaviour: the pages don't bury me in text: explanations wait behind a "?", and are short there too (#211). A failing
 * test here means the app broke a rule: fix the code, not the test (see "Behaviour tests" in AGENTS.md).
 */
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";

import ReplaysPage from "../pages/ReplaysPage";

const state = vi.hoisted(() => ({ replay_set: "all" }));

vi.mock("../api/jobs", () => ({ useJob: () => ({ running: false, run: vi.fn(), cancel: vi.fn() }) }));
vi.mock("../api/queries", () => {
  const idle = { mutate: vi.fn(), isPending: false, isError: false };
  return {
    useSettings: () => ({
      data: {
        client: "stable", folders: "", source_mode: "library", skipped_installs: [], player: "me", latest: 500,
        date_range: "all", replay_set: state.replay_set, auto_analyse: false, download_maps: true,
      },
    }),
    useLibrary: () => ({ data: { scanned: true, replays: 12, files: [], sources: [], players: [{ name: "me", replays: 12 }] } }),
    useInstalls: () => ({ data: [] }),
    useMeta: () => ({ data: { date_choices: [{ key: "all", label: "Any time" }], latest_choices: [100, 500, 1000] } }),
    useSelection: () => ({ data: undefined, isError: false }),
    useAnalysisStatus: () => ({ data: undefined }),
    useAnalysedReplays: () => ({ data: undefined }),
    useUpload: () => ({ upload: vi.fn() }),
    useForgetFiles: () => idle,
    usePatchSettings: () => idle,
  };
});

describe("Replays (#211)", () => {
  it.each(["all", "best"])("says which plays count in Analyse's \"?\", not under the buttons (%s)", (replay_set) => {
    state.replay_set = replay_set;
    render(<MemoryRouter><ReplaysPage /></MemoryRouter>);
    const title = screen.getByRole("heading", { name: /2 ·\s*Analyse/ });
    expect(within(title).getByRole("note").getAttribute("aria-label")).toMatch(/every play counts, including fails and retries/i);
    const said = screen.getAllByText(/every play counts|best pass|only passed plays/i);
    expect(said.filter((e) => !e.closest(".hint"))).toEqual([]);
  });

  it("explains each step in a sentence or two", () => {
    render(<MemoryRouter><ReplaysPage /></MemoryRouter>);
    for (const name of [/1 ·\s*Find replays/, /2 ·\s*Analyse/]) {
      const hint = within(screen.getByRole("heading", { name })).getByRole("note").getAttribute("aria-label") ?? "";
      expect(hint.length).toBeGreaterThan(0);
      expect(hint.length, hint).toBeLessThanOrEqual(120);
    }
  });
});
