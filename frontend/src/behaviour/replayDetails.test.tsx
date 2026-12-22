/**
 * Behaviour: what the replay player of Detailed Map Analysis shows to understand a miss: the judgements so far, the
 * keys pressed, the pen on the tablet, where accuracy dropped, and slower or faster playing (#199). A failing test
 * here means the app broke a rule: fix the code, not the test (see "Behaviour tests" in AGENTS.md).
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Player } from "../components/ReplayPlayer";
import type { Playback, PlaybackNote } from "../lib/replay";
import { accuracyZones, keyAt, keyPresses } from "../lib/replayStats";
import { tabletView } from "../lib/tablet";

vi.mock("../lib/theme", () => ({ useTheme: () => ({ dark: true }) }));

const note = (time: number, result: number, error: number | null): PlaybackNote => ({
  kind: "circle", time, end_time: time, x: 256, y: 192, combo: 1, colour: 0, spans: 1, path: [], result,
  head_hit: result > 0, end_hit: null, error,
});

// ten seconds: 300s, then a stretch of 100s and a miss
const NOTES = [
  note(1000, 300, -4), note(2000, 300, 6), note(3000, 300, -2), note(4000, 100, 40), note(5000, 100, -45),
  note(6000, 100, 38), note(7000, 0, null), note(8000, 300, 2),
];

const play = (): Playback => ({
  radius: 36, preempt: 600, fade_in: 400, hidden: false, rate: 1, hit300: 30, hit100: 70, hit50: 110, start: 0, end: 10_000,
  // K1 pressed at 1 s, 2 s and 3 s; K2 at 4 s
  frames: { t: [0, 1000, 1050, 2000, 2050, 3000, 3050, 4000, 4050, 10_000], x: Array(10).fill(256), y: Array(10).fill(192), keys: [0, 5, 0, 5, 0, 5, 0, 10, 0, 0] },
  notes: NOTES,
  mistakes: [],
});

/** What the play-so-far line says for ``name`` (300, Miss, Accuracy …). */
const stat = (name: string) => {
  const list = document.querySelector('dl[aria-label="The play so far"]') as HTMLElement;
  return within(list).getByText(name, { selector: "dt" }).nextElementSibling?.textContent;
};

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

describe("Watching a replay", () => {
  it("lets me play it slower or faster: from a quarter of its speed to twice it (#199)", () => {
    render(<Player pb={play()} />);
    const speeds = within(screen.getByRole("radiogroup", { name: "Speed" })).getAllByRole("radio");
    expect(speeds.map((r) => r.closest("label")?.textContent)).toEqual(["0.25×", "0.5×", "0.75×", "1×", "1.5×", "2×"]);
  });

  it("counts my 300s, 100s, 50s and misses up to the moment shown, with my accuracy and unstable rate (#199)", () => {
    render(<Player pb={play()} />);
    const slider = screen.getByRole("slider", { name: "Position in the replay" });
    expect(stat("300")).toBe("0");
    fireEvent.keyDown(slider, { key: "End" });
    expect([stat("300"), stat("100"), stat("50"), stat("Miss")]).toEqual(["4", "3", "0", "1"]);
    expect(stat("Accuracy")).toBe(`${(((4 * 300 + 3 * 100) / (8 * 300)) * 100).toFixed(2)}%`);
    expect(Number(stat("UR"))).toBeGreaterThan(200);
    fireEvent.keyDown(slider, { key: "Home" });
    fireEvent.keyDown(slider, { key: "PageUp" }); // 5 s: three 300s and two 100s
    expect([stat("300"), stat("100"), stat("Miss")]).toEqual(["3", "2", "0"]);
  });

  it("counts each key's presses and knows the key held at a moment (#199)", () => {
    const [k1, k2] = keyPresses(play().frames);
    expect(keyAt(k1, 3500)).toEqual({ count: 3, held: false });
    expect(keyAt(k1, 3020)).toEqual({ count: 3, held: true });
    expect(keyAt(k2, 4020)).toEqual({ count: 1, held: true });
  });

  it("marks on the timeline where my accuracy dropped: where many notes were 100s, not where they were 300s; its key in full screen (#199)", () => {
    const zones = accuracyZones(NOTES, 0, 10_000, 10);
    const at = (ms: number) => zones.find((z) => z.from <= ms && ms < z.to) ?? zones[0];
    expect(at(5000).share100).toBeGreaterThan(0.5);
    expect(at(1500).share100).toBe(0);
    expect(screen.queryByRole("list", { name: "The timeline's tint" })).toBeNull();
    render(<Player pb={play()} />);
    expect(screen.queryByRole("list", { name: "The timeline's tint" })).toBeNull();
    enterFullScreen();
    expect(within(screen.getByRole("list", { name: "The timeline's tint" })).getByText("many 100s")).toBeInTheDocument();
  });

  it("shows my pen on my tablet area when I play with a tablet, and not with a mouse (#199)", () => {
    const setup = { device: "tablet", area_w_mm: 60, area_h_mm: 40, area_x_mm: 76, area_y_mm: 47, tablet_w_mm: 152, tablet_h_mm: 95, screen_w_px: 1920, screen_h_px: 1080 };
    const { unmount } = render(<Player pb={play()} view={tabletView(setup as never)} />);
    expect(screen.getByRole("img", { name: "Your pen on the tablet" })).toBeInTheDocument();
    unmount();
    render(<Player pb={play()} />);
    expect(screen.queryByRole("img", { name: "Your pen on the tablet" })).toBeNull();
  });
});
