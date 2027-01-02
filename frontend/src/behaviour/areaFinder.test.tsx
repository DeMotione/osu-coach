/**
 * Behaviour: "Find area" on Gear finds my tablet area from how far my hand comfortably reaches. I scribble over my whole
 * tablet in full screen, and Gear changes only when I take the area it found. A failing test here means the app broke a
 * rule: fix the code, not the test (see "Behaviour tests" in AGENTS.md).
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import SetupTipsPage from "../pages/SetupTipsPage";

const q = vi.hoisted(() => ({ setup: {} as Record<string, unknown>, save: vi.fn() }));

vi.mock("../lib/theme", () => ({ useTheme: () => ({ dark: true }) }));
vi.mock("../api/queries", () => ({
  useSetupTips: () => ({ data: { advice: [] }, isPending: false, error: null }),
  useSetup: () => ({ data: q.setup }),
  useSaveSetup: () => ({ mutate: q.save, isPending: false, isError: false, error: null }),
}));

const full = (el: Element | null) => {
  Object.defineProperty(document, "fullscreenElement", { value: el, configurable: true });
  document.dispatchEvent(new Event("fullscreenchange"));
};
const field = (name: string | RegExp) => (screen.getByRole("spinbutton", { name }) as HTMLInputElement).value;
const click = async (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const pad = () => screen.getByRole("img", { name: "Draw here with your pen" });

/** Scribbles a box in the middle of the tablet over, ``times`` times. */
function scribble(times: number) {
  const at = (x: number, y: number) => ({ clientX: x * window.innerWidth, clientY: y * window.innerHeight, buttons: 1 });
  for (let t = 0; t < times; t++) {
    fireEvent.pointerDown(pad(), at(0.25, 0.2));
    for (let y = 0.2, right = true; y <= 0.8; y += 0.04, right = !right)
      for (let i = 0; i <= 10; i++) fireEvent.pointerMove(pad(), at(right ? 0.25 + i * 0.05 : 0.75 - i * 0.05, y));
    fireEvent.pointerUp(pad());
  }
}

beforeEach(() => {
  localStorage.clear();
  q.save.mockClear();
  q.setup = {
    device: "tablet", handedness: "right", client: "stable", area_w_mm: 58, area_h_mm: 42, area_x_mm: 76, area_y_mm: 47.5, area_rotation: 0,
    tablet_w_mm: 152, tablet_h_mm: 95, screen_w_px: 1920, screen_h_px: 1080, mouse_dpi: 800, ingame_sens: null, keyboard: "standard",
  };
  full(null);
  // jsdom has neither
  vi.stubGlobal("PointerEvent", MouseEvent);
  HTMLElement.prototype.requestFullscreen = function (this: HTMLElement) {
    full(this);
    return Promise.resolve();
  };
  document.exitFullscreen = () => {
    full(null);
    return Promise.resolve();
  };
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  render(
    <MemoryRouter>
      <SetupTipsPage />
    </MemoryRouter>,
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLElement.prototype, "requestFullscreen");
});

describe("Find area", () => {
  it("tells me what to set my tablet to before I draw", async () => {
    await click("Find area");
    expect(screen.getByText(/width 152, height 95, X 76, Y 47\.5, rotation 0/)).toBeInTheDocument();
  });

  it("finds an area from my scribbles, and changes Gear only when I take it", async () => {
    await click("Find area");
    await click("Start drawing");
    expect(document.fullscreenElement).not.toBeNull();
    scribble(3);
    await act(async () => void fireEvent.keyDown(window, { code: "Space" }));
    expect(document.fullscreenElement).toBeNull();
    expect(screen.getByRole("img", { name: /Your area on your tablet/ })).toBeInTheDocument();
    expect(field("Area width (mm)")).toBe("58");
    await click("Use in Gear");
    expect(screen.queryByRole("dialog")).toBeNull();
    const [w, h] = [Number(field("Area width (mm)")), Number(field("Area height (mm)"))];
    expect(w).toBeGreaterThan(70);
    expect(w / h).toBeCloseTo(16 / 9, 1);
    expect(Number(field(/^Area X/))).toBeCloseTo(76, -1);
  });

  it("keeps my drawing when I close the window, so I can add to it", async () => {
    await click("Find area");
    await click("Start drawing");
    scribble(1);
    await act(async () => void fireEvent.keyDown(window, { code: "Escape" }));
    expect(screen.getByText(/Not enough covered yet/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Use in Gear" })).toBeDisabled();
    await click("Close");
    await click("Find area");
    await click("Draw more");
    scribble(2);
    await act(async () => full(null)); // full screen left some other way
    expect(screen.getByRole("button", { name: "Use in Gear" })).toBeEnabled();
  });

  it("says so when full screen doesn't open", async () => {
    HTMLElement.prototype.requestFullscreen = () => Promise.reject(new Error("no"));
    await click("Find area");
    await click("Start drawing");
    expect(screen.getByRole("alert")).toHaveTextContent("Full screen didn't open");
  });

  it("is there only when I play on a tablet", () => {
    fireEvent.click(screen.getByRole("radio", { name: "Mouse" }));
    expect(screen.queryByRole("button", { name: "Find area" })).toBeNull();
  });
});
