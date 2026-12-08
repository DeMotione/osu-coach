/**
 * Behaviour: picking a day. A failing test here means the app broke a rule: fix the code, not the test (see
 * "Behaviour tests" in AGENTS.md).
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { DatePicker } from "../components/DateRangePicker";

describe("A goal's deadline", () => {
  it("is picked in the same calendar as Progress's dates, not the browser's own date field (#164)", () => {
    const onChange = vi.fn();
    const { container } = render(<DatePicker label="Deadline" min="2026-12-08" value="2027-01-05" onChange={onChange} />);
    expect(container.querySelector('input[type="date"]')).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Deadline: 05 Jan 2027" }));
    const calendar = screen.getByRole("dialog", { name: "Pick a day" });
    expect(within(calendar).getByText("Tue, 05 Jan")).toBeInTheDocument();
    // a day before the first one allowed can't be picked
    fireEvent.click(within(calendar).getByRole("button", { name: "Previous month" }));
    expect(within(calendar).getByRole("button", { name: "Mon, 07 Dec, out of range" })).toBeDisabled();
    expect(within(calendar).getByRole("button", { name: "Previous month" })).toBeDisabled();
    // Cancel keeps the day; a day clicked and applied is the new one
    fireEvent.click(within(calendar).getByRole("button", { name: "Cancel" }));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Deadline: 05 Jan 2027" }));
    const again = screen.getByRole("dialog", { name: "Pick a day" });
    fireEvent.click(within(again).getByRole("button", { name: "Fri, 15 Jan" }));
    fireEvent.click(within(again).getByRole("button", { name: "Apply" }));
    expect(onChange).toHaveBeenCalledWith("2027-01-15");
  });
});
