/**
 * Behaviour: full screen with the space bar while I watch a replay (#207). A failing test here means the app broke a
 * rule: fix the code, not the test (see "Behaviour tests" in AGENTS.md).
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Player } from "../components/ReplayPlayer";
import type { Playback } from "../lib/replay";

vi.mock("../lib/theme", () => ({ useTheme: () => ({ dark: true }) }));

const play: Playback = {
  radius: 36, preempt: 600, fade_in: 400, hidden: false, rate: 1, hit300: 30, hit100: 70, hit50: 110, start: 0, end: 60_000,
  frames: { t: [0, 30_000, 60_000], x: [256, 300, 256], y: [192, 200, 192], keys: [0, 5, 0] },
  notes: [],
  mistakes: [],
};

const setFull = (el: Element | null) => {
  Object.defineProperty(document, "fullscreenElement", { value: el, configurable: true });
  document.dispatchEvent(new Event("fullscreenchange"));
};
const space = (on: Element = document.body) => fireEvent.keyDown(on, { key: " " });

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  HTMLElement.prototype.requestFullscreen = function (this: HTMLElement) {
    setFull(this);
    return Promise.resolve();
  };
  document.exitFullscreen = () => {
    setFull(null);
    return Promise.resolve();
  };
});

afterEach(() => setFull(null));

describe("The space bar while I watch a replay (#207)", () => {
  it("opens the replay in full screen, and leaves it when I press it again", () => {
    render(<Player pb={play} />);
    space();
    expect(document.fullscreenElement).toHaveClass("replay");
    expect(screen.getByRole("button", { name: "Leave full screen" })).toBeInTheDocument();
    space();
    expect(document.fullscreenElement).toBeNull();
  });

  it("does so after I clicked Play, but presses a button I reached with Tab", () => {
    render(<Player pb={play} />);
    const button = screen.getByRole("button", { name: "Play" });
    fireEvent.pointerDown(button);
    expect(space(button)).toBe(false); // taken: the button isn't pressed by it
    expect(document.fullscreenElement).toHaveClass("replay");
    space();
    fireEvent.keyDown(document.body, { key: "Tab" });
    expect(space(button)).toBe(true); // left to the button
    expect(document.fullscreenElement).toBeNull();
  });

  it("still types a space in a field, and does nothing while a window is open over the page", () => {
    render(
      <>
        <input aria-label="Find a replay" />
        <Player pb={play} />
      </>,
    );
    expect(space(screen.getByRole("textbox"))).toBe(true); // left to the field
    const dialog = document.createElement("dialog");
    dialog.setAttribute("open", "");
    document.body.append(dialog);
    space();
    dialog.remove();
    expect(document.fullscreenElement).toBeNull();
  });

  it("is left alone on a page without the replay", () => {
    render(<Player pb={play} />).unmount();
    expect(space()).toBe(true);
    expect(document.fullscreenElement).toBeNull();
  });
});
