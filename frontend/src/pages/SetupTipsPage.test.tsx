import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";

import SetupTipsPage from "./SetupTipsPage";

const q = vi.hoisted(() => ({ advice: [] as Record<string, unknown>[], setup: {} as Record<string, unknown> }));

vi.mock("../api/queries", () => ({
  useSetupTips: () => ({ data: { advice: q.advice }, isPending: false, error: null }),
  useSetup: () => ({ data: q.setup }),
  useSaveSetup: () => ({ mutate: vi.fn(), isPending: false, isError: false, error: null }),
}));

const advice = (key: string, title: string, verdict: string, over = {}) => ({ key, title, verdict, why: `Why ${title}.`, changes: [], where: null, ...over });
const page = () =>
  render(
    <MemoryRouter>
      <SetupTipsPage />
    </MemoryRouter>,
  );

beforeEach(() => {
  q.advice = [];
  q.setup = {
    device: "tablet", handedness: "right", client: "lazer", area_w_mm: 58, area_h_mm: 42, area_x_mm: 76, area_y_mm: 47.5,
    tablet_w_mm: 152, tablet_h_mm: 95, screen_w_px: 1920, screen_h_px: 1080, mouse_dpi: 800, ingame_sens: null, keyboard: "standard",
  };
});

it("counts the settings that fit and says what is left to do", () => {
  q.advice = [
    advice("area_size", "Tablet area size", "change", {
      changes: [{ setting: "Area width", now: "58 mm", to: "62.1 mm" }, { setting: "Area position", now: null, to: "move it 2.1 mm left" }],
      where: "Your tablet driver.",
    }),
    advice("keys", "Keys", "unknown"),
    advice("offset", "Audio offset", "keep"),
  ];
  page();
  expect(screen.getByText("1 of 3")).toBeInTheDocument();
  expect(screen.getByText("1 change to try. Play a few maps to check the rest.")).toBeInTheDocument();
  const row = (name: RegExp) => screen.getByRole("row", { name });
  expect(row(/Tablet area size/)).toHaveTextContent("Change");
  expect(within(row(/Tablet area size/)).getByText("58 to 62.1 mm")).toBeInTheDocument();
  expect(within(row(/Tablet area size/)).getByText("move it 2.1 mm left")).toBeInTheDocument();
  expect(within(row(/Tablet area size/)).getByText("Your tablet driver.")).toBeInTheDocument();
  expect(row(/Keys/)).toHaveTextContent("Not enough plays yet");
  expect(row(/Audio offset/)).toHaveTextContent("Fits");
});

it("draws the area as it is typed, and says when it goes over the edge of the tablet", () => {
  page();
  expect(screen.getByRole("img", { name: "Your area on the tablet, 58 × 42 mm" })).toBeInTheDocument();
  expect(screen.getByText(/covers 17% of the tablet/)).toBeInTheDocument();
  const width = screen.getByRole("spinbutton", { name: "Area width (mm)" });
  fireEvent.change(width, { target: { value: "200" } });
  expect(screen.getByRole("img", { name: /200 × 42 mm, over its edge/ })).toBeInTheDocument();
  expect(screen.getByText(/goes over the edge of the tablet/)).toBeInTheDocument();
  fireEvent.change(width, { target: { value: "" } });
  expect(screen.getByText("Fill in the width and height of your area.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("radio", { name: "Mouse" }));
  expect(screen.getByText("You move your mouse 6.1 cm to cross the screen.")).toBeInTheDocument();
});
