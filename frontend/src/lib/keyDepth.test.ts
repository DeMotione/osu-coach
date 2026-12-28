import { describe, expect, it } from "vitest";

import type { Schemas } from "../api/client";
import { keyDepth } from "./keyDepth";

const setup = (over: Partial<Schemas["SetupModel"]>) => over as Schemas["SetupModel"];
const sayo = setup({
  keyboard: "sayo", sayo_stroke_mm: 3.95, sayo_trigger_mm: 0.5, sayo_release_mm: 0.3, sayo_rt: true, sayo_rt_trigger_mm: 0.2,
  sayo_rt_release_mm: 0.25, sayo_full_stroke: false, sayo_rt_upper_mm: 0.7, sayo_rt_lower_mm: 3.85,
});

describe("how deep you press", () => {
  it("draws a SayoDevice's fixed points and where its rapid trigger works", () => {
    expect(keyDepth(sayo)).toEqual({
      stroke: 3.95, clicks: 0.5, letsGo: 0.3, zone: { from: 0.7, to: 3.85 },
      note: "In the pink part the key clicks after 0.2 mm down and lets go after 0.25 mm up.",
    });
  });

  it("uses the whole key with Full Stroke, and no rapid trigger with RT Mode off", () => {
    expect(keyDepth({ ...sayo, sayo_full_stroke: true })?.zone).toEqual({ from: 0, to: 3.95 });
    const off = keyDepth({ ...sayo, sayo_rt: false, sayo_full_stroke: true });
    expect(off?.zone).toBeNull();
    expect(off?.note).toBe("The key clicks at 0.5 mm and lets go at 0.3 mm.");
  });

  it("says what is missing instead of drawing a guess", () => {
    expect(keyDepth({ ...sayo, sayo_rt_lower_mm: null })).toMatchObject({ zone: null, note: expect.stringContaining("RT Lower Bound") });
    expect(keyDepth({ ...sayo, sayo_rt_upper_mm: 3.9 })).toMatchObject({ zone: null, note: expect.stringContaining("no room") });
    expect(keyDepth({ ...sayo, sayo_rt: false, sayo_trigger_mm: null })?.note).toContain("Fill in Trigger");
    expect(keyDepth({ ...sayo, sayo_stroke_mm: null })?.stroke).toBe(4);
  });

  it("draws a rapid-trigger keyboard from its actuation point, and nothing for an ordinary one", () => {
    const rt = setup({ keyboard: "rapid_trigger", actuation_mm: 1.2, rt_release_mm: 0.15 });
    expect(keyDepth(rt)).toMatchObject({ clicks: 1.2, letsGo: null, zone: { from: 1.2, to: 4 } });
    expect(keyDepth({ ...rt, rt_release_mm: null })).toMatchObject({ zone: null, note: expect.stringContaining("Fill in the sensitivity") });
    expect(keyDepth({ ...rt, actuation_mm: null })).toBeNull();
    expect(keyDepth(setup({ keyboard: "standard" }))).toBeNull();
  });
});
