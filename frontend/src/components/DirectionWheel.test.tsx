import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Schemas } from "../api/client";
import { tabletView } from "../lib/tablet";
import { judge } from "../lib/verdict";
import { DirectionWheel } from "./DirectionWheel";
import { drawingLayout } from "./tabletLayout";

describe("the wheel of jump directions", () => {
  it("has a piece for each direction, red where clearly worse, faint with a ? where too few jumps tell nothing", () => {
    const groups = judge([
      { label: "left", rate: 0.09, n: 900 },
      { label: "right", rate: 0.02, n: 1500 },
      { label: "up", rate: 0.5, n: 6 },
      { label: "down", rate: null, n: 0 },
    ]);
    const { container } = render(<DirectionWheel groups={groups} label="Missed by jump direction" />);
    expect(screen.getByRole("img", { name: "Missed by jump direction" })).toBeInTheDocument();
    expect(container.querySelectorAll(".wheel__part")).toHaveLength(3); // no jumps down: no piece
    expect(container.querySelector(".wheel__part--worse")).toHaveTextContent("9.0%Left");
    expect(container.querySelector(".wheel__part--few")).toHaveTextContent("50%?Up");
    // the few jumps up don't shrink the others: the worst direction is the longest piece
    expect(container.querySelector(".wheel__part--worse path")?.getAttribute("d")).toContain("A100 100");
    expect(container.querySelector(".wheel__average")).toBeInTheDocument();
  });
});

describe("the tablet's drawing", () => {
  const view = (s: object) => tabletView({ device: "tablet", screen_w_px: 1920, screen_h_px: 1080, ...s } as Schemas["SetupModel"]);

  it("keeps the shapes, and all of it inside, however narrow it is", () => {
    for (const s of [{ area_w_mm: 58, area_h_mm: 42 }, { area_w_mm: 58, area_h_mm: 42, tablet_w_mm: 152, tablet_h_mm: 95 }, { area_w_mm: 300, area_h_mm: 60 }]) {
      for (const width of [340, 760, 1080]) {
        const l = drawingLayout(view(s), width);
        expect(l.area!.width / l.area!.height).toBeCloseTo(s.area_w_mm / s.area_h_mm);
        expect(l.surface.x).toBeGreaterThanOrEqual(0);
        expect(l.measure!.down).toBeLessThan(1000 - 3 * l.text); // room for "42 mm"
        expect(l.measure!.across + l.text / 2).toBeLessThan(620);
        expect(l.text * l.scale).toBeGreaterThanOrEqual(13 - 1e-9); // readable on a phone
      }
    }
    expect(drawingLayout(view({ device: "mouse" }), 760).measure).toBeNull();
  });
});
