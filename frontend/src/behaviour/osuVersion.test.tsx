/**
 * Behaviour: osu! coach follows the osu! version I play (stable or lazer), chosen in Settings or in the setup guide
 * (#189). A failing test here means the app broke a rule: fix the code, not the test (see "Behaviour tests" in
 * AGENTS.md).
 */
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Schemas } from "../api/client";
import { ExportPanel } from "../components/ExportPanel";
import { KeysCard } from "../pages/TappingPage";

vi.mock("../api/queries", () => ({
  useExportPreview: () => ({ data: undefined }),
  useMergeStable: () => ({ mutate: vi.fn(), isPending: false }),
  useMeta: () => ({ data: { lazer_found: true } }),
}));
vi.mock("../api/jobs", () => ({
  useJob: () => ({ job: undefined, running: false, error: null, run: vi.fn(), cancel: vi.fn(), dismiss: vi.fn() }),
}));

const group = (presses: number, shares: [string, number][]): Schemas["KeyGroup"] => ({
  presses,
  shares: shares.map(([key, share]) => ({ key, share })),
  hold_ms: 80,
});

// streams played on a keyboard in stable, plus a few lazer replays
const keys: Schemas["KeyUsage"] = {
  streams: group(4000, [["K1", 0.4], ["K2", 0.4], ["L", 0.1], ["R", 0.1]]),
  other: group(6000, [["K1", 0.5], ["K2", 0.3], ["M1", 0.1], ["L", 0.1]]),
  chatter_per_1000: 0,
};
const keyNames = (list: string) =>
  within(screen.getByRole("list", { name: new RegExp(list) }))
    .getAllByRole("listitem")
    .map((li) => li.querySelector(".key-shares__key")?.textContent);

describe("The osu! version I play", () => {
  it("names my keys as lazer records them: only left and right", () => {
    render(<KeysCard keys={keys} alternation={0.95} client="lazer" />);
    expect(keyNames("streams and bursts").sort()).toEqual(["L", "R"]);
    expect(keyNames("other notes").sort()).toEqual(["L", "R"]);
    const streams = screen.getByRole("list", { name: /streams and bursts/ });
    expect(within(streams).getAllByText("50%")).toHaveLength(2); // K1 + L on the left, K2 + R on the right
  });

  it("names my keys as stable records them: keyboard keys K1 / K2 and mouse buttons M1 / M2", () => {
    render(<KeysCard keys={keys} alternation={0.95} client="stable" />);
    for (const list of ["streams and bursts", "other notes"])
      expect(keyNames(list)).toEqual(expect.arrayContaining(["K1", "K2", "M1", "M2"]));
  });

  it("never shows lazer's L / R keys when I play stable: only stable's keys are counted then", () => {
    render(<KeysCard keys={keys} alternation={0.95} client="stable" />);
    for (const list of ["streams and bursts", "other notes"]) {
      expect(keyNames(list)).not.toContain("L");
      expect(keyNames(list)).not.toContain("R");
    }
  });

  it("opens the map lists' 'Get these maps into osu!' on my version, and follows it when I change it", () => {
    const maps: Schemas["MapRow"][] = [];
    const panel = (preferred: "stable" | "lazer") => (
      <ExportPanel maps={maps} name="playlist" preferred={preferred} title="Get all these maps into osu!" sub="" />
    );
    const { rerender } = render(panel("stable"));
    expect(screen.getByRole("tab", { selected: true })).toHaveTextContent("osu!stable");
    rerender(panel("lazer"));
    expect(screen.getByRole("tab", { selected: true })).toHaveTextContent("osu!lazer");
  });
});
