/**
 * Behaviour: a playing replay and its music go on undisturbed. A failing test here means the app broke a rule: fix the
 * code, not the test (see "Behaviour tests" in AGENTS.md).
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { api } from "../api/client";
import { invalidateLibrary, invalidateResults, usePlayback } from "../api/queries";
import { Player } from "../components/ReplayPlayer";
import type { Playback } from "../lib/replay";
import type { LoadedSkin } from "../lib/skin";

const look = vi.hoisted(() => ({ dark: true }));
vi.mock("../lib/theme", () => ({ useTheme: () => look }));

const PLAY: Playback = {
  radius: 36, preempt: 600, fade_in: 400, hidden: false, rate: 1, hit300: 30, hit100: 70, hit50: 110, start: 0, end: 60_000,
  frames: { t: [0, 60_000], x: [256, 256], y: [192, 192], keys: [0, 0] },
  notes: [],
  mistakes: [],
};

/** The browser's music: it plays on by itself with the clock, and notes what it was told. */
class Music {
  static last: Music;
  static made = 0;
  static loaded = true;
  moves: number[] = [];
  pauses = 0;
  paused = true;
  seeking = false;
  error = null;
  muted = false;
  volume = 1;
  playbackRate = 1;
  duration = 300;
  private at = 0;
  constructor(public src: string) {
    Music.last = this;
    Music.made++;
  }
  get readyState() {
    return Music.loaded ? 4 : 1;
  }
  get currentTime() {
    return this.at;
  }
  set currentTime(s: number) {
    this.moves.push(s);
    this.at = s;
  }
  pass(ms: number) {
    if (!this.paused && Music.loaded) this.at += (ms / 1000) * this.playbackRate;
  }
  play() {
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.pauses++;
    this.paused = true;
  }
  removeAttribute() {}
  addEventListener() {}
}

let now = 0;
let frames: FrameRequestCallback[] = [];

/** ``ms`` pass and the browser draws a frame. */
function frame(ms = 16) {
  now += ms;
  Music.last.pass(ms);
  const due = frames;
  frames = [];
  act(() => due.forEach((f) => f(now)));
}
const play = (ms: number) => {
  for (let t = 0; t < ms; t += 16) frame();
};
const position = () => Number(screen.getByRole("slider", { name: "Position in the replay" }).getAttribute("aria-valuenow"));

beforeEach(() => {
  now = 1000;
  frames = [];
  Music.made = 0;
  Music.loaded = true;
  look.dark = true;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("Audio", Music);
  vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => frames.push(f));
  vi.stubGlobal("cancelAnimationFrame", () => (frames = []));
});

afterEach(() => {
  vi.unstubAllGlobals();
  Object.defineProperty(document, "fullscreenElement", { value: null, configurable: true });
});

function press() {
  fireEvent.click(screen.getByRole("button", { name: "Play" }));
  play(1000);
  Music.last.moves = [];
  Music.last.pauses = 0;
}

describe("Watching a replay with its music", () => {
  it("lets the music play on when the computer hitches for a moment, and the replay stays with it (#199)", () => {
    render(<Player pb={PLAY} audio="/music.mp3" />);
    press();
    for (let i = 0; i < 4; i++) {
      frame(300);
      play(600);
    }
    expect(Music.last.moves).toEqual([]);
    expect(Music.last.pauses).toBe(0);
    play(200);
    expect(Math.abs(position() - Music.last.currentTime * 1000)).toBeLessThan(150);
  });

  it("doesn't stop, restart or move the music when I go full screen, or change the skin or the theme (#199)", () => {
    const skin = { ref: "skin:a", ini: {}, sprites: {}, tinted: () => null, hitsound: "/a.wav" } as unknown as LoadedSkin;
    const { rerender } = render(<Player pb={PLAY} audio="/music.mp3" />);
    press();
    Object.defineProperty(document, "fullscreenElement", { value: document.querySelector(".replay"), configurable: true });
    act(() => void document.dispatchEvent(new Event("fullscreenchange")));
    expect(document.querySelector(".replay--full")).not.toBeNull();
    play(300);
    rerender(<Player pb={PLAY} audio="/music.mp3" skin={skin} />);
    play(300);
    look.dark = false;
    rerender(<Player pb={PLAY} audio="/music.mp3" skin={skin} />);
    play(300);
    expect(Music.made).toBe(1);
    expect(Music.last.moves).toEqual([]);
    expect(Music.last.pauses).toBe(0);
    expect(position()).toBeGreaterThan(1500);
  });

  it("waits for the music to load, so the two start together, but never for good (#199)", () => {
    Music.loaded = false;
    render(<Player pb={PLAY} audio="/music.mp3" />);
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    play(1000);
    expect(position()).toBe(0);
    Music.loaded = true;
    play(1000);
    expect(position()).toBeGreaterThan(700);
    expect(Math.abs(position() - Music.last.currentTime * 1000)).toBeLessThan(150);
    Music.loaded = false;
    const stuck = position();
    play(6000);
    expect(position()).toBeGreaterThan(stuck + 1000);
  });

  it("isn't loaded again when a scan or an analysis ends while I watch (#199)", async () => {
    const asked = vi.spyOn(api, "POST").mockResolvedValue({ data: PLAY, response: new Response() } as never);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const Watching = () => <p>{usePlayback("/a.osr", false).data ? "watching" : "loading"}</p>;
    render(
      <QueryClientProvider client={qc}>
        <Watching />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(screen.getByText("watching")).toBeInTheDocument());
    await act(async () => {
      await invalidateLibrary(qc);
      await invalidateResults(qc);
    });
    expect(asked).toHaveBeenCalledTimes(1);
  });
});
