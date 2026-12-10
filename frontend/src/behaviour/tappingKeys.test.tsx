/**
 * Behaviour: how I tap. A failing test here means the app broke a rule: fix the code, not the test (see
 * "Behaviour tests" in AGENTS.md).
 */
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Schemas } from "../api/client";
import { KeysCard } from "../pages/TappingPage";

const group = (presses: number, shares: [string, number][], hold_ms: number): Schemas["KeyGroup"] => ({
  presses,
  shares: shares.map(([key, share]) => ({ key, share })),
  hold_ms,
});

describe("The Tapping page's keys", () => {
  it("show my stream tapping apart from the other notes, and only stream tapping is judged: single tapping the rest is my choice (#156)", () => {
    // single-tapped with the left key outside streams, streams alternated
    const keys: Schemas["KeyUsage"] = {
      streams: group(4000, [["K1", 0.52], ["K2", 0.48]], 78),
      other: group(6000, [["K1", 0.93], ["K2", 0.07]], 72),
      chatter_per_1000: 0.8,
    };
    const { container } = render(<KeysCard keys={keys} alternation={0.94} />);
    expect(container).not.toHaveTextContent(/one finger|\blean\b|\brely\b/i);
    expect(screen.getByText(/In streams you use both fingers/)).toBeInTheDocument();
    const streams = screen.getByRole("list", { name: /streams and bursts/ });
    expect(within(streams).getByText("52%")).toBeInTheDocument();
    const other = screen.getByRole("list", { name: /other notes/ });
    expect(within(other).getByText("93%")).toBeInTheDocument();
    expect(screen.getByText("Hold in streams")).toBeInTheDocument();
    expect(screen.getByText("Hold on other notes")).toBeInTheDocument();
  });

  it("say nothing about a player who taps only one key and plays no streams (#156)", () => {
    const keys: Schemas["KeyUsage"] = {
      streams: group(0, [], 0),
      other: group(3000, [["K1", 1]], 70),
      chatter_per_1000: 0,
    };
    const { container } = render(<KeysCard keys={keys} alternation={null} />);
    expect(container.querySelector(".verdict")).toBeNull();
    expect(container).not.toHaveTextContent(/one finger|\blean\b|\brely\b|alternate more/i);
  });
});
