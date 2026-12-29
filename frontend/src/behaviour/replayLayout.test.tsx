/**
 * Behaviour: Detailed Map Analysis shows my tablet area beside the replay, the replay's result at its end, plays the
 * map's music with it, and picks a replay in a window opened from the top of the page (#199). A failing test here means the app broke a rule: fix the
 * code, not the test (see "Behaviour tests" in AGENTS.md).
 */
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Player } from "../components/ReplayPlayer";
import type { Playback, PlaybackNote } from "../lib/replay";
import { tabletView } from "../lib/tablet";
import CheckPage from "../pages/CheckPage";

const q = vi.hoisted(() => ({ searches: [] as string[] }));

vi.mock("../lib/theme", () => ({ useTheme: () => ({ dark: true }) }));
vi.mock("../charts/Chart", () => ({ Chart: () => null }));
vi.mock("../components/Clicks", () => ({ ClicksView: () => null }));
vi.mock("../api/queries", () => {
  const replay = (path: string, map: string) => ({
    path, played_at: "2026-12-01T18:00:00Z", player: "someone", map, mods: "", rate: 1, accuracy: 0.95, beatmap_md5: path,
    analysable: true, reason: null,
  });
  const replays = [replay("/a.osr", "Artist - Song A [Hard]"), replay("/b.osr", "Other - Song B [Insane]")];
  return {
    useCheckReplays: (_path: string | null, _only: boolean, search = "") => {
      q.searches.push(search);
      return { data: { replays, selected: "/a.osr", available: true, focus_md5: null }, isPending: false, error: null };
    },
    useCheckReport: () => ({ data: undefined, error: null, isFetching: false, refetch: () => undefined }),
    useSettings: () => ({ data: { download_maps: false } }),
    useUpload: () => ({ upload: async () => [], error: null }),
    usePlayback: () => ({ data: undefined, error: null }),
    useMapMusic: () => ({ data: undefined, isFetching: false, isError: false }),
    useSetup: () => ({ data: SETUP }),
    useSkins: () => ({ data: { skins: [], chosen: null } }),
    useChosenSkin: () => ({ data: null }),
    useChooseSkin: () => ({ mutate: () => undefined, isPending: false, error: null }),
    useUploadSkin: () => ({ mutate: () => undefined, isPending: false, error: null }),
    useMeta: () => ({ data: undefined }),
  };
});

const SETUP = {
  device: "tablet", screen_w_px: 1920, screen_h_px: 1080, area_w_mm: 60, area_h_mm: 40, area_x_mm: 76, area_y_mm: 47.5,
  tablet_w_mm: 152, tablet_h_mm: 95,
};

const note = (time: number, result: number): PlaybackNote => ({
  kind: "circle", time, end_time: time, x: 256, y: 192, combo: 1, colour: 0, spans: 1, path: [], result,
  head_hit: result > 0, end_hit: null, error: result ? 5 : null,
});

const play = (): Playback => ({
  radius: 36, preempt: 600, fade_in: 400, hidden: false, rate: 1, hit300: 30, hit100: 70, hit50: 110, start: 0, end: 5000,
  frames: { t: [0, 5000], x: [256, 256], y: [192, 192], keys: [0, 0] },
  notes: [note(1000, 300), note(2000, 300), note(3000, 300), note(4000, 300)],
  mistakes: [],
});

/** The value a tile of the tablet card shows for ``label``. */
const tile = (card: HTMLElement, label: string) => within(card).getByText(label).closest(".stat")?.querySelector(".stat__value")?.textContent;

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  q.searches = [];
});

describe("Watching a replay beside my tablet", () => {
  it("shows my tablet area next to the replay, measured, with my pen in it (#199)", () => {
    render(<Player pb={play()} view={tabletView(SETUP as never)} />);
    const card = screen.getByRole("heading", { name: /Tablet area/ }).closest("section") as HTMLElement;
    expect(within(card).getByRole("img", { name: "Your pen on the tablet" })).toBeInTheDocument();
    expect(tile(card, "Width")).toBe("60 mm");
    expect(tile(card, "Height")).toBe("40 mm");
    expect(tile(card, "Centre")).toBe("76, 47.5 mm");
    expect(tile(card, "Covers")).toBe("16.6%");
  });

  it("shows the play's result at the end of the replay, and plays it again from the start when I ask (#199)", () => {
    render(<Player pb={play()} about={{ map: "Song", client: "stable", combo: 4, mapCombo: 4 }} />);
    expect(screen.queryByRole("group", { name: "The play's result" })).toBeNull();
    const slider = screen.getByRole("slider", { name: "Position in the replay" });
    fireEvent.keyDown(slider, { key: "End" });
    const result = screen.getByRole("group", { name: "The play's result" });
    expect(within(result).getByText("SS")).toBeInTheDocument();
    expect(within(result).getByText("100.00%")).toBeInTheDocument();
    fireEvent.click(within(result).getByRole("button", { name: /Watch again/ }));
    expect(slider.getAttribute("aria-valuenow")).toBe("0");
    expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
  });
});

describe("The play over the replay", () => {
  it("shows the map's BPM, speed, AR, OD, CS and HP right under the play's stats (#199)", () => {
    render(<Player pb={play()} about={{ map: "Song", bpm: 180, rate: 1.5, ar: 9.67, od: 8.5, cs: 4, hp: 5 }} />);
    const map = document.querySelector('dl[aria-label="The map"]') as HTMLElement;
    const value = (label: string) => within(map).getByText(label).nextElementSibling?.textContent;
    expect([value("BPM"), value("Speed"), value("AR"), value("OD"), value("CS"), value("HP")]).toEqual(["180", "×1.5", "9.7", "8.5", "4.0", "5.0"]);
    const sofar = document.querySelector('dl[aria-label="The play so far"]') as HTMLElement;
    expect(sofar.compareDocumentPosition(map) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("Hearing a replay", () => {
  afterEach(() => localStorage.clear());

  it("plays the map's music where the replay is when I press play, and keeps the sound off once I turn it off (#199)", async () => {
    const played: HTMLMediaElement[] = [];
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) {
      played.push(this);
      return Promise.resolve();
    });
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    const first = render(<Player pb={play()} audio="/music.mp3" />);
    const slider = screen.getByRole("slider", { name: "Position in the replay" });
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    await act(async () => undefined);
    expect(played).toHaveLength(1);
    expect(played[0].src).toContain("/music.mp3");
    expect(played[0].currentTime).toBeCloseTo(2); // 2 s in, where the replay was
    expect(played[0].muted).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Sound on" }));
    expect(played[0].muted).toBe(true);
    first.unmount();

    render(<Player pb={play()} audio="/music.mp3" />);
    expect(screen.getByRole("button", { name: "Sound off" })).toBeInTheDocument();
  });

  it("turns the replay's sound down with a volume slider, and keeps it at that volume next time (#199)", () => {
    const first = render(<Player pb={play()} audio="/music.mp3" />);
    const volume = screen.getByRole("slider", { name: "Volume" });
    fireEvent.change(volume, { target: { value: "0.3" } });
    expect(volume).toHaveAttribute("aria-valuetext", "30%");
    first.unmount();

    render(<Player pb={play()} audio="/music.mp3" />);
    expect(screen.getByRole("slider", { name: "Volume" })).toHaveAttribute("aria-valuetext", "30%");
  });
});

describe("Picking a replay", () => {
  it("opens a window from the top of the page where I search my replays and pick one, or drop my own file (#199)", () => {
    render(
      <MemoryRouter>
        <CheckPage />
      </MemoryRouter>,
    );
    const tablet = screen.getByRole("heading", { name: /Tablet area/ });
    const pick = screen.getByRole("button", { name: "Pick a replay" });
    expect(pick.compareDocumentPosition(tablet) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(pick);
    const dialog = screen.getByRole("dialog", { name: "Pick a replay" });
    expect(within(dialog).getByText("Check a replay file")).toBeInTheDocument();
    const rows = () => within(within(dialog).getByRole("table", { name: "Your replays" })).getAllByRole("row").slice(1);
    expect(rows()).toHaveLength(2);
    fireEvent.change(within(dialog).getByRole("searchbox"), { target: { value: "song b" } });
    expect(rows()).toHaveLength(1);
    fireEvent.click(within(rows()[0]).getByText("Other - Song B [Insane]"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("heading", { name: /Other - Song B \[Insane\]/ })).toBeInTheDocument();
  });
});
