/**
 * Behaviour: I can't save settings that no device can have, or that can't work together (#213): Gear says what is wrong,
 * marks the fields, and keeps what I had; everything else is still saved. A failing test here means the app broke a
 * rule: fix the code, not the test (see "Behaviour tests" in AGENTS.md).
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RecommendationControls } from "../components/RecommendationControls";
import SetupTipsPage from "../pages/SetupTipsPage";

const FITS = {
  device: "tablet", handedness: "right", client: "lazer", area_w_mm: 60, area_h_mm: 40, area_x_mm: null, area_y_mm: null,
  tablet_w_mm: 152, tablet_h_mm: 95, screen_w_px: 1920, screen_h_px: 1080, mouse_dpi: null, ingame_sens: null,
  keyboard: "sayo", actuation_mm: null, rt_press_mm: null, rt_release_mm: null, sayo_stroke_mm: 4, sayo_trigger_mm: 0.4,
  sayo_release_mm: 0.3, sayo_rt: true, sayo_rt_trigger_mm: 0.2, sayo_rt_release_mm: 0.2, sayo_full_stroke: false,
  sayo_rt_upper_mm: 0.2, sayo_rt_lower_mm: 3.8,
};
const q = vi.hoisted(() => ({ saved: [] as Record<string, unknown>[], setup: {} as Record<string, unknown> }));

vi.mock("../api/queries", () => ({
  useSetupTips: () => ({ data: { advice: [] }, isPending: false, error: null }),
  useSetup: () => ({ data: q.setup }),
  useSaveSetup: () => ({ mutate: (body: Record<string, unknown>) => q.saved.push(body), isPending: false, isError: false, error: null }),
}));

const gear = (setup: Record<string, unknown>) => {
  q.setup = setup;
  render(
    <MemoryRouter>
      <SetupTipsPage />
    </MemoryRouter>,
  );
};
const field = (name: RegExp) => screen.getByRole("spinbutton", { name });
const type = (name: RegExp, value: string) => fireEvent.change(field(name), { target: { value } });
const pause = () => act(() => void vi.advanceTimersByTime(1000));
const LOWER = /^RT Lower Bound/;
const UPPER = /^RT Upper Bound/;
const NO_ROOM = /Not saved\. RT Lower Bound must be deeper than RT Upper Bound\./;

beforeEach(() => {
  q.saved = [];
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe("Settings that can't be (#213)", () => {
  it("doesn't save a rapid trigger range with no room, says why, and saves it once it has some", () => {
    gear(FITS);
    type(LOWER, "0.2");
    pause();
    expect(q.saved).toEqual([]);
    expect(screen.getByText(NO_ROOM)).toBeInTheDocument();
    expect(field(LOWER)).toHaveAttribute("aria-invalid", "true");
    expect(field(UPPER)).toHaveAttribute("aria-invalid", "true");
    expect(field(LOWER)).toHaveValue(0.2); // left as I typed it, to be corrected

    type(LOWER, "3.5");
    pause();
    expect(q.saved.at(-1)).toMatchObject({ sayo_rt_upper_mm: 0.2, sayo_rt_lower_mm: 3.5 });
    expect(screen.queryByText(NO_ROOM)).toBeNull();
    expect(field(LOWER)).not.toHaveAttribute("aria-invalid");
  });

  it("lets me change both bounds one after the other, though they don't fit together in between", () => {
    gear({ ...FITS, sayo_rt_upper_mm: 0.2, sayo_rt_lower_mm: 1 });
    type(UPPER, "1.5");
    pause();
    type(LOWER, "3");
    pause();
    expect(q.saved).toHaveLength(1);
    expect(q.saved[0]).toMatchObject({ sayo_rt_upper_mm: 1.5, sayo_rt_lower_mm: 3 });
  });

  it("says it of settings saved before this was checked, and still saves my aim settings", () => {
    gear({ ...FITS, sayo_rt_lower_mm: 0.2 });
    expect(screen.getByText(NO_ROOM)).toBeInTheDocument();
    type(/^Area width/, "70");
    pause();
    expect(q.saved).toEqual([{ ...FITS, sayo_rt_lower_mm: 0.2, area_w_mm: 70 }]);
  });

  it("doesn't mind bounds that aren't used: with Full Stroke, or without rapid trigger", () => {
    gear({ ...FITS, sayo_rt_lower_mm: 0.2, sayo_full_stroke: true });
    expect(screen.queryByText(NO_ROOM)).toBeNull();
  });

  it.each([
    [/^Stroke/, "0", {}], [/^Trigger/, "0", {}], [/^RT Release/, "0", {}], [/^Area width/, "0", {}],
    [/^Mouse DPI/, "0", { device: "mouse", mouse_dpi: 800 }], [/^osu! sensitivity/, "0", { device: "mouse", ingame_sens: 1 }],
  ])("doesn't save %s at %s", (name, value, setup) => {
    gear({ ...FITS, ...setup });
    type(name, value);
    pause();
    expect(q.saved).toEqual([]);
    expect(field(name)).toHaveAttribute("aria-invalid", "true");
  });

  it("doesn't search a playlist of impossible stars, and marks the field", () => {
    render(<RecommendationControls current="aim" measured={{ aim: 50 }} comfort={5} onApply={vi.fn()} />);
    const show = screen.getByRole("button", { name: "Show maps" });
    fireEvent.click(screen.getByRole("button", { name: /^Try other skill ratings/ }));
    const comfort = screen.getByRole("spinbutton", { name: /^Comfort difficulty/ });
    fireEvent.change(comfort, { target: { value: "99" } });
    expect(show).toBeDisabled();
    expect(comfort).toHaveAttribute("aria-invalid", "true");
    fireEvent.change(comfort, { target: { value: "6" } });
    expect(show).toBeEnabled();
  });
});
