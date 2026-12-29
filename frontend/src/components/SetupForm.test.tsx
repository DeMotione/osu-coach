import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { SetupDetails, type Setup } from "./SetupForm";

const sayo = {
  device: "tablet", handedness: "right", client: "stable", keyboard: "sayo", screen_w_px: 1920, screen_h_px: 1080,
  sayo_rt: null, sayo_full_stroke: null, sayo_rt_trigger_mm: 0.2, sayo_rt_upper_mm: 0.5,
} as unknown as Setup;
const field = (name: RegExp) => screen.queryByRole("spinbutton", { name });

it("fades the rapid-trigger values while RT Mode is off, and the bounds while Full Stroke is on, and keeps them", () => {
  const RT = [/^RT Trigger/, /^RT Release/];
  const BOUNDS = [/^RT Upper Bound/, /^RT Lower Bound/];
  const { rerender } = render(<SetupDetails value={sayo} onChange={vi.fn()} />);
  // rapid trigger counts as on until it is switched off
  for (const name of [...RT, ...BOUNDS]) expect(field(name)).toBeEnabled();

  rerender(<SetupDetails value={{ ...sayo, sayo_full_stroke: true }} onChange={vi.fn()} />);
  for (const name of BOUNDS) expect(field(name)).toBeDisabled();
  expect(field(/^RT Upper Bound/)).toHaveValue(0.5);
  for (const name of RT) expect(field(name)).toBeEnabled();

  rerender(<SetupDetails value={{ ...sayo, sayo_rt: false }} onChange={vi.fn()} />);
  for (const name of [...RT, ...BOUNDS]) expect(field(name)).toBeDisabled();
  expect(field(/^RT Trigger/)).toHaveValue(0.2);
  expect(screen.getByRole("checkbox", { name: /^RT Mode/ })).not.toBeChecked();
  for (const name of [/^Stroke/, /^Trigger/, /^Release/]) expect(field(name)).toBeEnabled();
});

it("changes only the switch when RT Mode or Full Stroke is pressed, never the values of the faded fields", () => {
  const onChange = vi.fn();
  render(<SetupDetails value={sayo} onChange={onChange} />);
  fireEvent.click(screen.getByRole("checkbox", { name: /^RT Mode/ }));
  fireEvent.click(screen.getByRole("checkbox", { name: /^Full Stroke/ }));
  expect(onChange.mock.calls).toEqual([[{ sayo_rt: false }], [{ sayo_full_stroke: true }]]);
});

it("doesn't pass on a number that can't be saved, and says so at the field", () => {
  const onChange = vi.fn();
  render(<SetupDetails value={{ ...sayo, area_w_mm: 58 }} onChange={onChange} />);
  const width = screen.getByRole("spinbutton", { name: "Area width (mm)" });
  fireEvent.change(width, { target: { value: "900" } });
  fireEvent.change(width, { target: { value: "-1" } });
  fireEvent.change(screen.getByRole("spinbutton", { name: "Screen width (px)" }), { target: { value: "19" } });
  expect(onChange).not.toHaveBeenCalled();
  expect(width).toHaveAttribute("aria-invalid", "true");
  expect(width).toHaveAccessibleDescription("Not saved: 0 to 500");
  expect(width).toHaveValue(-1); // left as typed, to be corrected
  fireEvent.change(width, { target: { value: "60.5" } });
  expect(onChange).toHaveBeenCalledExactlyOnceWith({ area_w_mm: 60.5 });
  expect(width).not.toHaveAttribute("aria-invalid");
  fireEvent.change(width, { target: { value: "" } });
  expect(onChange).toHaveBeenLastCalledWith({ area_w_mm: null }); // emptied on purpose
});

it("goes back to the number from before when what is typed stops being one that can be saved", () => {
  const onChange = vi.fn();
  const { rerender } = render(<SetupDetails value={{ ...sayo, area_w_mm: 58 }} onChange={onChange} />);
  const type = (value: string) => fireEvent.change(screen.getByRole("spinbutton", { name: "Area width (mm)" }), { target: { value } });
  type("90");
  expect(onChange).toHaveBeenLastCalledWith({ area_w_mm: 90 });
  rerender(<SetupDetails value={{ ...sayo, area_w_mm: 90 }} onChange={onChange} />);
  type("900");
  expect(onChange).toHaveBeenLastCalledWith({ area_w_mm: 58 });
});

it("asks for the size of a tablet that isn't on the list", () => {
  const onChange = vi.fn();
  render(<SetupDetails value={sayo} onChange={onChange} />);
  const tablet = screen.getByRole("combobox", { name: /^Tablet/ });
  expect(tablet).toHaveDisplayValue("Not set");
  fireEvent.change(tablet, { target: { value: "152x95" } });
  expect(onChange).toHaveBeenLastCalledWith({ tablet_w_mm: 152, tablet_h_mm: 95 });
  expect(screen.queryByRole("spinbutton", { name: "Tablet width (mm)" })).toBeNull();
  fireEvent.change(tablet, { target: { value: "other" } });
  fireEvent.change(screen.getByRole("spinbutton", { name: "Tablet width (mm)" }), { target: { value: "160" } });
  expect(onChange).toHaveBeenLastCalledWith({ tablet_w_mm: 160 });
});
