/**
 * Behaviour: a replay I start is heard from its first moment. A failing test here means the app broke a rule: fix the
 * code, not the test (see "Behaviour tests" in AGENTS.md).
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Player } from "../components/ReplayPlayer";
import type { Playback } from "../lib/replay";
import { ThemeProvider } from "../lib/theme";

const PLAY: Playback = {
  radius: 36, preempt: 600, fade_in: 400, hidden: false, rate: 1, hit300: 30, hit100: 70, hit50: 110, start: 0, end: 60_000,
  frames: { t: [0, 60_000], x: [256, 256], y: [192, 192], keys: [0, 0] },
  notes: [],
  mistakes: [],
};
const DOWNLOADING = "Downloading the map's music…";

/** The browser's music: it plays on by itself with the clock. */
class Music {
  static last: Music | null = null;
  paused = true;
  seeking = false;
  error = null;
  muted = false;
  volume = 1;
  playbackRate = 1;
  duration = 300;
  readyState = 4;
  currentTime = 0;
  constructor() {
    Music.last = this;
  }
  play() {
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
  removeAttribute() {}
  addEventListener() {}
}

let now = 0;
let frames: FrameRequestCallback[] = [];

function pass(ms: number) {
  for (let t = 0; t < ms; t += 16) {
    now += 16;
    if (Music.last && !Music.last.paused) Music.last.currentTime += 0.016;
    const due = frames;
    frames = [];
    act(() => due.forEach((f) => f(now)));
  }
}
const position = () => Number(screen.getByRole("slider", { name: "Position in the replay" }).getAttribute("aria-valuenow"));
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  now = 1000;
  frames = [];
  Music.last = null;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("Audio", Music);
  vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => frames.push(f));
  vi.stubGlobal("cancelAnimationFrame", () => (frames = []));
  localStorage.clear();
});

afterEach(() => vi.unstubAllGlobals());

describe("Starting a replay whose music is still being downloaded", () => {
  it("waits for the music and says so, then both start together from the beginning", () => {
    const { rerender } = render(<Player pb={PLAY} audioNote={DOWNLOADING} audioComing />, { wrapper: ThemeProvider });
    press("Play");
    pass(3000);
    expect(position()).toBe(0);
    expect(screen.getByText("Downloading the map's music: the replay starts with it.")).toBeInTheDocument();
    rerender(<Player pb={PLAY} audio="/music.mp3" />);
    pass(1000);
    expect(Music.last!.paused).toBe(false);
    expect(position()).toBeGreaterThan(700);
    expect(Math.abs(position() - Music.last!.currentTime * 1000)).toBeLessThan(150);
  });

  it("goes on without it when it takes too long, or can't be had", () => {
    const { unmount } = render(<Player pb={PLAY} audioNote={DOWNLOADING} audioComing />, { wrapper: ThemeProvider });
    press("Play");
    pass(12_000);
    expect(position()).toBeGreaterThan(1000);
    unmount();
    const other = render(<Player pb={PLAY} audioNote={DOWNLOADING} audioComing />, { wrapper: ThemeProvider });
    press("Play");
    pass(500);
    other.rerender(<Player pb={PLAY} audioNote="The map's music couldn't be downloaded: only the hits are heard." />);
    pass(1000);
    expect(position()).toBeGreaterThan(700);
  });

  it("doesn't wait when I muted the replays, and can be paused while it waits", () => {
    localStorage.setItem("osu-coach.replay-muted", "1");
    const { unmount } = render(<Player pb={PLAY} audioNote={DOWNLOADING} audioComing />, { wrapper: ThemeProvider });
    press("Play");
    pass(1000);
    expect(position()).toBeGreaterThan(700);
    unmount();
    localStorage.clear();
    render(<Player pb={PLAY} audioNote={DOWNLOADING} audioComing />, { wrapper: ThemeProvider });
    press("Play");
    pass(500);
    press("Pause");
    expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
    expect(screen.queryByText("Downloading the map's music: the replay starts with it.")).toBeNull();
    expect(position()).toBe(0);
  });
});
