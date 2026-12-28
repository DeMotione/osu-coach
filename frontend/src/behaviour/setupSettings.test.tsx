/**
 * Behaviour: Gear shows my aim settings and my tapping settings under the setup tips, always open and apart, and
 * saves a change by itself, so the tablet beside a replay in Detailed Map Analysis follows it (#199). A failing test
 * here means the app broke a rule: fix the code, not the test (see "Behaviour tests" in AGENTS.md).
 */
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import SetupTipsPage from "../pages/SetupTipsPage";

const q = vi.hoisted(() => ({ saved: [] as Record<string, unknown>[] }));

vi.mock("../api/queries", () => ({
  useSetupTips: () => ({ data: { advice: [] }, isPending: false, error: null }),
  useSetup: () => ({ data: SETUP }),
  useSaveSetup: () => ({
    mutate: (body: Record<string, unknown>) => q.saved.push(body),
    isPending: false,
    isError: false,
    error: null,
  }),
}));

const SETUP = {
  device: "tablet", handedness: "right", client: "lazer", area_w_mm: 60, area_h_mm: 40, area_x_mm: 76, area_y_mm: 47.5,
  tablet_w_mm: 152, tablet_h_mm: 95, screen_w_px: 1920, screen_h_px: 1080, mouse_dpi: null, ingame_sens: null,
  keyboard: "sayo", actuation_mm: null, rt_press_mm: null, rt_release_mm: null, sayo_stroke_mm: 4, sayo_trigger_mm: 0.2,
  sayo_release_mm: 0.2, sayo_rt: true, sayo_rt_trigger_mm: 0.2, sayo_rt_release_mm: 0.2, sayo_full_stroke: false,
  sayo_rt_upper_mm: null, sayo_rt_lower_mm: null,
};

const page = () =>
  render(
    <MemoryRouter>
      <SetupTipsPage />
    </MemoryRouter>,
  );
const card = (name: string) => screen.getByRole("heading", { name: new RegExp(`^${name}`) }).closest("section") as HTMLElement;

beforeEach(() => {
  q.saved = [];
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe("Gear", () => {
  it("shows my aim settings and my tapping settings under the setup tips, each in its own card, without opening anything (#199)", () => {
    page();
    expect(screen.getByRole("heading", { level: 1, name: "Gear" })).toBeInTheDocument();
    const aim = card("Aim");
    const tapping = card("Tapping");
    expect(within(aim).getByRole("spinbutton", { name: "Area width (mm)" })).toHaveValue(60);
    expect(within(aim).queryByText(/SayoDevice/)).toBeNull();
    expect(within(tapping).getByRole("spinbutton", { name: /^Stroke \(mm\)/ })).toHaveValue(4);
    expect(within(tapping).queryByRole("spinbutton", { name: "Area width (mm)" })).toBeNull();
    // the tips come first
    const tips = screen.getByRole("heading", { name: /^Setup tips/ });
    expect(tips.compareDocumentPosition(aim) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(tips.compareDocumentPosition(tapping) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("saves a change by itself a moment after it is made, and when I leave the page at once (#199)", () => {
    const view = page();
    fireEvent.change(within(card("Aim")).getByRole("spinbutton", { name: "Area width (mm)" }), { target: { value: "70" } });
    expect(q.saved).toHaveLength(0);
    act(() => void vi.advanceTimersByTime(1000));
    expect(q.saved).toHaveLength(1);
    expect(q.saved[0]).toMatchObject({ area_w_mm: 70, area_h_mm: 40 });

    fireEvent.change(within(card("Aim")).getByRole("spinbutton", { name: "Area height (mm)" }), { target: { value: "45" } });
    view.unmount(); // straight to Detailed Map Analysis
    expect(q.saved).toHaveLength(2);
    expect(q.saved[1]).toMatchObject({ area_w_mm: 70, area_h_mm: 45 });
  });
});
