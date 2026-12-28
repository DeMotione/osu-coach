/**
 * Behaviour: with a mouse, the replay player shows how my mouse moves instead of a tablet; and Setup Settings previews
 * my tablet area, or my mouse map, while I set it (#199). A failing test here means the app broke a rule: fix the code,
 * not the test (see "Behaviour tests" in AGENTS.md).
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Player } from "../components/ReplayPlayer";
import type { Playback } from "../lib/replay";
import { handView } from "../lib/tablet";
import SetupTipsPage from "../pages/SetupTipsPage";

vi.mock("../lib/theme", () => ({ useTheme: () => ({ dark: true }) }));
vi.mock("../api/queries", () => ({
  useSetupTips: () => ({ data: { advice: [] }, isPending: false, error: null }),
  useSetup: () => ({ data: SETUP }),
  useSaveSetup: () => ({ mutate: () => undefined, isPending: false, isError: false, error: null }),
}));

const SETUP = {
  device: "tablet", handedness: "right", client: "lazer", area_w_mm: 60, area_h_mm: 40, area_x_mm: 76, area_y_mm: 47.5,
  tablet_w_mm: 152, tablet_h_mm: 95, screen_w_px: 1920, screen_h_px: 1080, mouse_dpi: 800, ingame_sens: 1, keyboard: "standard",
};

const play = (): Playback => ({
  radius: 36, preempt: 600, fade_in: 400, hidden: false, rate: 1, hit300: 30, hit100: 70, hit50: 110, start: 0, end: 5000,
  frames: { t: [0, 5000], x: [256, 256], y: [192, 192], keys: [0, 0] },
  notes: [],
  mistakes: [],
});

const card = (name: RegExp) => screen.getByRole("heading", { name }).closest("section") as HTMLElement;

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(500);
});

describe("Watching a replay with a mouse", () => {
  it("shows my mouse's movement on a mouse map beside the replay, not a tablet (#199)", () => {
    render(<Player pb={play()} view={handView({ ...SETUP, device: "mouse" } as never)} />);
    const map = card(/^Mouse map/);
    expect(within(map).getByRole("img", { name: "Your mouse's movement" })).toBeInTheDocument();
    // 1920 px at 800 DPI and 1×: 61 mm of the hand
    expect(within(map).getByText("Whole screen").closest(".stat")).toHaveTextContent("61 × 34.3");
    expect(screen.queryByRole("heading", { name: /Tablet area/ })).toBeNull();
  });
});

describe("Setting my tablet area", () => {
  const page = () =>
    render(
      <MemoryRouter>
        <SetupTipsPage />
      </MemoryRouter>,
    );
  const area = () => {
    const r = screen.getByRole("img", { name: "Preview of your tablet area" }).querySelector(".tablet-area__area") as Element;
    return Object.fromEntries(["x", "y", "width", "height"].map((k) => [k, Number(r.getAttribute(k))]));
  };
  const type = (label: string, value: string) =>
    fireEvent.change(screen.getByRole("spinbutton", { name: new RegExp(`^${label}`) }), { target: { value } });

  it("shows at once how its size and position look on my tablet, before anything is saved (#199)", () => {
    page();
    const before = area();
    type("Area width \\(mm\\)", "90");
    expect(area().width / before.width).toBeCloseTo(1.5);
    const wide = area();
    type("Area X \\(mm\\)", "60");
    expect(area().x).toBeLessThan(wide.x);
    expect(area().width).toBeCloseTo(wide.width);
  });

  it("says when part of the area is off the tablet (#199)", () => {
    page();
    expect(screen.queryByText(/off the tablet/)).toBeNull();
    type("Area X \\(mm\\)", "20");
    expect(screen.getByText(/off the tablet/)).toBeInTheDocument();
  });

  it("becomes my mouse map when I change to a mouse (#199)", () => {
    page();
    fireEvent.click(within(card(/^Aim/)).getByText("Mouse", { exact: true }));
    expect(screen.queryByRole("img", { name: "Preview of your tablet area" })).toBeNull();
    expect(screen.getByRole("img", { name: "Preview of your mouse map" })).toBeInTheDocument();
  });
});
