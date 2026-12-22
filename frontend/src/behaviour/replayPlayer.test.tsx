/**
 * Behaviour: watching a replay in Detailed Map Analysis. A failing test here means the app broke a rule: fix the code,
 * not the test (see "Behaviour tests" in AGENTS.md).
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Player } from "../components/ReplayPlayer";
import type { Mistake, Playback } from "../lib/replay";

vi.mock("../lib/theme", () => ({ useTheme: () => ({ dark: true }) }));

const mistake = (time: number, kind: Mistake["kind"], label: string, timestamp: string): Mistake => ({
  time, kind, label, timestamp, x: 256, y: 192, reason: "aim",
});

// a minute of play: a miss, a slider break, a missed slider end
const MISTAKES = [
  mistake(12_000, "miss", "Miss: aimed off the note", "00:12:000"),
  mistake(30_500, "slider_break", "Slider break: left the slider", "00:30:500"),
  mistake(47_250, "slider_end", "Slider end missed", "00:47:250"),
];

const play = (mistakes: Mistake[] = MISTAKES): Playback => ({
  radius: 36, preempt: 600, fade_in: 400, hidden: false, rate: 1, hit300: 30, hit100: 70, hit50: 110, start: 0, end: 60_000,
  frames: { t: [0, 30_000, 60_000], x: [256, 300, 256], y: [192, 200, 192], keys: [0, 5, 0] },
  notes: [],
  mistakes,
});

const position = () => Number(screen.getByRole("slider", { name: "Position in the replay" }).getAttribute("aria-valuenow"));

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  Object.defineProperty(document, "fullscreenElement", { value: null, configurable: true });
});

/** Full screen as the browser does it: the element asked becomes the document's full-screen element. */
function enterFullScreen() {
  HTMLElement.prototype.requestFullscreen = function (this: HTMLElement) {
    Object.defineProperty(document, "fullscreenElement", { value: this, configurable: true });
    document.dispatchEvent(new Event("fullscreenchange"));
    return Promise.resolve();
  };
  fireEvent.click(screen.getByRole("button", { name: "Full screen" }));
}

describe("The replay player", () => {
  it("puts every miss, slider break and missed slider end of the play on its timeline, and says what they are in full screen (#199)", () => {
    render(<Player pb={play()} />);
    for (const m of MISTAKES) expect(screen.getByRole("button", { name: `${m.timestamp} ${m.label}` })).toBeInTheDocument();
    // beside the replay the timeline speaks for itself: its key only takes room in full screen
    expect(screen.queryByRole("list", { name: "Mistakes on the timeline" })).toBeNull();
    enterFullScreen();
    const legend = screen.getByRole("list", { name: "Mistakes on the timeline" });
    expect(within(legend).getAllByRole("listitem")).toHaveLength(3);
  });

  it("goes to the exact moment of a mistake I press, stops there, and says what happened (#199)", () => {
    render(<Player pb={play()} />);
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "00:30:500 Slider break: left the slider" }));
    expect(position()).toBe(30_500);
    expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument(); // stopped, to look at it
    expect(screen.getByText("Slider break: left the slider")).toBeInTheDocument();
  });

  it("steps from one mistake to the next and back (#199)", () => {
    render(<Player pb={play()} />);
    fireEvent.click(screen.getByRole("button", { name: "Next mistake" }));
    expect(position()).toBe(12_000);
    fireEvent.click(screen.getByRole("button", { name: "Next mistake" }));
    expect(position()).toBe(30_500);
    fireEvent.click(screen.getByRole("button", { name: "Next mistake" }));
    expect(position()).toBe(47_250);
    expect(screen.getByRole("button", { name: "Next mistake" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Previous mistake" }));
    expect(position()).toBe(30_500);
  });

  it("says so when the play has no mistake to jump to (#199)", () => {
    render(<Player pb={play([])} />);
    expect(screen.getByText(/a clean play/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next mistake" })).toBeDisabled();
  });
});
