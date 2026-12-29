/**
 * Behaviour: in Detailed Map Analysis I make the replay or what is beside it larger, and the map's name and numbers
 * stand over the replay (#212). A failing test here means the app broke a rule: fix the code, not the test (see
 * "Behaviour tests" in AGENTS.md).
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Player } from "../components/ReplayPlayer";
import type { Playback } from "../lib/replay";

vi.mock("../lib/theme", () => ({ useTheme: () => ({ dark: true }) }));

const play: Playback = {
  radius: 36, preempt: 600, fade_in: 400, hidden: false, rate: 1, hit300: 30, hit100: 70, hit50: 110, start: 0, end: 5000,
  frames: { t: [0, 5000], x: [256, 256], y: [192, 192], keys: [0, 0] },
  notes: [],
  mistakes: [],
};

const line = () => screen.getByRole("separator", { name: "Size of the replay and what is beside it" });
const left = () => Number(line().getAttribute("aria-valuenow"));

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => localStorage.clear());

describe("The line between my screen and the replay (#212)", () => {
  it("starts in the middle, and moves left and right with the arrow keys, but never so far that one of them is gone", () => {
    render(<Player pb={play} />);
    expect(left()).toBe(50);
    fireEvent.keyDown(line(), { key: "ArrowLeft" });
    expect(left()).toBeLessThan(50);
    fireEvent.keyDown(line(), { key: "Home" });
    expect(left()).toBeGreaterThanOrEqual(20);
    fireEvent.keyDown(line(), { key: "End" });
    expect(left()).toBeGreaterThan(50);
    expect(left()).toBeLessThanOrEqual(80);
  });

  it("is where I left it next time, and back in the middle after a double click", () => {
    const first = render(<Player pb={play} />);
    fireEvent.keyDown(line(), { key: "ArrowRight" });
    const moved = left();
    expect(moved).toBeGreaterThan(50);
    first.unmount();

    render(<Player pb={play} />);
    expect(left()).toBe(moved);
    fireEvent.doubleClick(line());
    expect(left()).toBe(50);
  });
});

describe("The map over its replay (#212)", () => {
  it("shows the map's name, stars and numbers above the replay, not under it", () => {
    render(<Player pb={play} about={{ map: "Artist - Song [Hard]", stars: 5.5, bpm: 180, ar: 9 }} />);
    const replay = screen.getByRole("img", { name: /^The replay on its map/ });
    const above = (el: Element) => el.compareDocumentPosition(replay) & Node.DOCUMENT_POSITION_FOLLOWING;
    expect(above(screen.getByText("Artist - Song [Hard]"))).toBeTruthy();
    expect(above(screen.getByText("★ 5.50"))).toBeTruthy();
    expect(above(document.querySelector('dl[aria-label="The map"]') as Element)).toBeTruthy();
  });
});
