import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";

import type { Schemas } from "../api/client";
import type { Option } from "../charts/echarts";
import { chartTheme, type ChartTheme } from "../charts/palette";
import { SliderMissesCard } from "./SliderMisses";

const drawn: { option: Option } = { option: {} };
vi.mock("../charts/Chart", () => ({
  Chart: ({ build }: { build: (t: ChartTheme) => Option }) => {
    drawn.option = build(chartTheme(true));
    return null;
  },
}));

const cell = (length: number, speed: number, n: number, head: number, broke: number) => ({ length, speed, n, head, broke });
const misses: Schemas["SliderMisses"] = {
  length_top: 8,
  speed_top: 16,
  cells: [cell(1, 7, 3000, 20, 5), cell(1, 13, 300, 12, 2), cell(6, 13, 30, 5, 2), cell(2, 0, 4, 0, 0)],
};

const show = (m: Schemas["SliderMisses"] | null) => render(<MemoryRouter><SliderMissesCard misses={m} /></MemoryRouter>);
/** what each bar says and the count under its length: "1.2% 39 of 3,300" */
const bars = () => {
  const base = (drawn.option as { baseOption: { xAxis: { data: string[]; axisLabel: { formatter: (l: string, i: number) => string } }; series: { label: { formatter: (p: unknown) => string } }[] } }).baseOption;
  return Object.fromEntries(
    base.xAxis.data.map((l, i) => [l, `${base.series[0].label.formatter({ dataIndex: i })} ${/\{count\|(.*)\}/.exec(base.xAxis.axisLabel.formatter(l, i))?.[1]}`]),
  );
};
const top = () => (drawn.option as { baseOption: { yAxis: { max: number } } }).baseOption.yAxis.max;
const tile = (name: RegExp) => screen.getByRole("button", { name });

describe("SliderMissesCard", () => {
  it("has a tile per speed with its misses, and every length from 0-1 to 8+ with its count", () => {
    show(misses);
    expect(screen.getAllByRole("button")).toHaveLength(18); // All, 0 to 15 and 16+
    expect(tile(/^Speed 13: 21 of 330 sliders missed/)).toHaveTextContent("1321");
    expect(tile(/^Speed 13:/)).toHaveClass("speed-tile--worse");
    expect(tile(/^No sliders at speed 9$/)).toBeDisabled();
    expect(Object.keys(bars())).toEqual(["0-1", "1-2", "2-3", "3-4", "4-5", "5-6", "6-7", "7-8", "8+"]);
    expect(bars()["1-2"]).toBe("1.2% 39 of 3,300");
    expect(screen.getByRole("status")).toHaveTextContent("Sliders at speed 13 are your weak spot: you missed 21 of 330. Also sliders 6 to 7 circle widths long: 7 of 30.");
  });

  it("shows only the sliders of the speed clicked, says which in the chart's heading, and all again with All", () => {
    show(misses);
    const scale = top();
    expect(screen.getByRole("heading", { name: "All ball speeds" })).toBeInTheDocument();
    fireEvent.click(tile(/^Speed 13:/));
    expect(bars()["1-2"]).toBe("4.7% 14 of 300");
    expect(screen.getByRole("heading", { name: "Ball speed 13" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("At ball speed 13 you missed 21 of 330 (6.4%)");
    expect(top()).toBe(scale); // one scale, so the speeds compare
    fireEvent.click(tile(/^Speed 7:/)); // instead of 13, not with it
    expect(bars()["1-2"]).toBe("0.8% 25 of 3,000");
    expect(tile(/^Speed 13:/)).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(tile(/^All speeds:/));
    expect(tile(/^All speeds:/)).toHaveAttribute("aria-pressed", "true");
    expect(bars()["1-2"]).toBe("1.2% 39 of 3,300");
  });

  it("doesn't flatten the chart for one missed slider", () => {
    show({ ...misses, cells: [...misses.cells, cell(7, 7, 1, 1, 0)] });
    expect(bars()["7-8"]).toBe("100%? 1 of 1");
    expect(top()).toBeLessThan(50);
    expect(screen.getByText("A bar with a ? has too few sliders to tell.")).toBeInTheDocument();
  });

  it("practises the sliders of the weak length, or of the weak speed picked", () => {
    show(misses);
    const link = () => decodeURIComponent(screen.getByRole("link", { name: "Practise this" }).getAttribute("href")!);
    expect(link()).toContain("slider_length:long");
    fireEvent.click(tile(/^Speed 13:/));
    expect(link()).toContain("slider_speed:fast");
  });

  it("says when a speed has too few sliders, and when there are too few at all", () => {
    const { unmount } = show(misses);
    fireEvent.click(tile(/^Speed 0:/));
    expect(screen.getByRole("status")).toHaveTextContent("At ball speed 0 you missed 0 of 4 (0.0%). Too few sliders to tell.");
    unmount();
    show(null);
    expect(screen.getByText("Needs 100+ sliders.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Practise this" })).toBeNull();
  });
});
