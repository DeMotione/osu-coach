import { describe, expect, it } from "vitest";

import type { Schemas } from "../api/client";
import { keyDepth, keyProblems, savableKeys } from "./keyDepth";

const setup = (over: Partial<Schemas["SetupModel"]>) => over as Schemas["SetupModel"];
const sayo = setup({
  keyboard: "sayo", sayo_stroke_mm: 3.95, sayo_trigger_mm: 0.5, sayo_release_mm: 0.3, sayo_rt: true, sayo_rt_trigger_mm: 0.2,
  sayo_rt_release_mm: 0.25, sayo_full_stroke: false, sayo_rt_upper_mm: 0.7, sayo_rt_lower_mm: 3.85,
});

describe("key settings that can't work together (#213)", () => {
  const says = (over: Partial<Schemas["SetupModel"]>) => keyProblems({ ...sayo, ...over }).map((p) => p.text);

  it("finds none in settings that fit, or that aren't entered or in use", () => {
    expect(says({})).toEqual([]);
    expect(keyProblems(setup({ keyboard: "sayo" }))).toEqual([]);
    expect(says({ sayo_trigger_mm: 0.2, sayo_release_mm: 0.2 })).toEqual([]); // the same depth is a choice, not a mistake
    const bounds = { sayo_rt_upper_mm: 0.2, sayo_rt_lower_mm: 0.2 };
    expect(says({ ...bounds, sayo_full_stroke: true })).toEqual([]);
    expect(says({ ...bounds, sayo_rt: false })).toEqual([]);
    expect(says({ ...bounds, keyboard: "standard" })).toEqual([]);
  });

  it("names each that doesn't", () => {
    expect(says({ sayo_rt_upper_mm: 0.2, sayo_rt_lower_mm: 0.2 })).toEqual(["RT Lower Bound must be deeper than RT Upper Bound."]);
    expect(says({ sayo_release_mm: 0.6 })).toEqual(["Release can't be deeper than Trigger."]);
    expect(says({ sayo_rt_trigger_mm: 0.3 })).toEqual(["RT Trigger can't be more than RT Release."]);
    expect(says({ sayo_rt_lower_mm: 4 })).toEqual(["RT Lower Bound can't be more than the Stroke."]);
  });

  it("keeps the key settings saved before, and saves the rest", () => {
    const typed = { ...sayo, sayo_release_mm: 0.6, sayo_stroke_mm: 4, area_w_mm: 70 };
    expect(savableKeys(typed, sayo)).toEqual({ ...sayo, area_w_mm: 70 });
    expect(savableKeys({ ...sayo, sayo_stroke_mm: 4 }, sayo).sayo_stroke_mm).toBe(4);
  });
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
