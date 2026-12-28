import { describe, expect, it } from "vitest";

import type { Schemas } from "../api/client";
import { compareHover, starLevelHover, type SkillHover } from "./skillHover";
import { extremes, focusReason, focusRow, SCORE_SCALE, scoreRows, starRows, starScale } from "./skillRows";

const text = (h: SkillHover) => [h.title, h.summary ?? "", ...h.lines].join("\n");

const skill = (key: string, score: number | null, needs: string | null = null, atLeast: number | null = null): Schemas["SkillScore"] => ({
  key,
  label: `${key} label`,
  score,
  score_text: score === null ? "not enough data" : score.toFixed(0),
  low_data: false,
  too_few_misses: score === null,
  n: 100,
  facts: ["100 notes"],
  needs,
  at_least: atLeast,
});

describe("Star Levels: each skill at the star rating it holds up on", () => {
  const irt = (key: string, stars: number | null, low: number | null, high: number | null, state: string, extra: Partial<Schemas["SkillScore"]> = {}) => ({
    ...skill(key, stars === null ? null : 60),
    stars,
    stars_low: low,
    stars_high: high,
    state,
    natural: null,
    natural_unit: null,
    ...extra,
  });
  const skills = [
    irt("aim", 6.6, 6.3, 6.9, "measured"),
    irt("speed", 6.7, 6.2, 7.0, "measured", { natural: 221.4, natural_unit: "BPM" }),
    irt("accuracy", 5.4, 5.0, 5.8, "provisional", { natural: 8.04, natural_unit: "OD" }),
    irt("sliders", 7.4, 7.4, null, "untested", { needs: "play harder slider maps" }),
    irt("reading", null, null, null, "not_enough_data", { needs: "play 3 more maps" }),
    skill("consistency", 55),
  ];
  const rows = starRows(skills);

  it("in the API's order, without consistency, which it doesn't rate (#166)", () => {
    expect(rows.map((r) => [r.key, r.value, r.atLeast])).toEqual([
      ["aim", 6.6, false], ["speed", 6.7, false], ["accuracy", 5.4, false], ["sliders", 7.4, true], ["reading", null, false],
    ]);
  });

  it("on a scale from 0 to 11, longer when a skill or the level needs it", () => {
    expect(starScale(rows, 6.78)).toMatchObject({ max: 11, level: 6.78, digits: 1 });
    expect(starScale(rows, 6.78).ticks).toHaveLength(12);
    expect(starScale(starRows([irt("aim", 11.8, 11, 12, "measured")]), 6).max).toBe(13);
    expect(starScale([], null).level).toBeNull();
  });

  it("the focus is the weakest measured skill until one is clicked", () => {
    const scale = starScale(rows, 6);
    const why = (key: string | null) => {
      const row = focusRow(rows, key)!;
      return [row.key, focusReason(row, rows, scale, "SR", "your level")];
    };
    // sliders hold up on at least 7.4: its limit isn't known, so it isn't compared
    expect(why(null)).toEqual(["accuracy", "Your weakest skill, 1.3 SR below speed label, your strongest."]);
    expect(why("speed")).toEqual(["speed", "Your strongest skill, 0.7 SR above your level."]);
    expect(why("aim")).toEqual(["aim", "0.6 SR above your level."]);
    expect(why("sliders")).toEqual(["sliders", "Limit not found yet. Play harder slider maps."]);
    expect(why("reading")).toEqual(["reading", "Not measured yet. Play 3 more maps."]);
    expect(why("consistency")[0]).toBe("accuracy"); // not on this chart
    expect(focusRow([], null)).toBeUndefined();
  });

  it("explains what holding up means, without comparing with a star rating", () => {
    const html = text(starLevelHover(skills[0]));
    expect(html).toContain("aim label: holds up on 6.6★ maps");
    expect(html).toContain("fail only about 2 in 100 of its notes on typical 6.6★ maps");
    expect(html).toContain("Likely between 6.3★ and 6.9★");
    const help = { key: "aim", label: "Jumps", summary: "Hitting notes that are far apart.", what: "W", how: "H", practise: "P" };
    expect(text(starLevelHover(skills[0], help))).toContain("Hitting notes that are far apart.");
    expect(text(starLevelHover(skills[1]))).toContain("≈ 221 BPM");
    expect(text(starLevelHover(skills[2]))).toContain("90 in 100 of its single notes as 300s");
    expect(text(starLevelHover(skills[3]))).toContain("sliders label: 7.4★+ (limit not found yet)");
  });
});

describe("Comfort Score: each skill's points on maps of a star rating", () => {
  const skills = [skill("aim", 67), skill("sliders", 28), skill("stamina", null)];
  const at = (stars: number, rows: [number | null, number | null][], comfort = false): Schemas["CompareTarget"] => ({
    stars,
    comfort,
    locked: false,
    skills: rows.map(([score, change], i) => ({
      key: skills[i].key,
      score,
      change,
      at_least: null,
      demand: change === null ? null : 1 - change / 100,
      maps: null,
      needs: null,
    })),
    weakest: "sliders",
    pass_chance: 0.36,
  });
  const harder = at(7.6, [[61, -6], [19, -9], [null, null]]);
  const easier = at(5.6, [[72, 5], [33, 5], [null, null]]);

  it("shows the points at the star rating picked, and the weakest there", () => {
    expect(scoreRows(skills, harder, 6.59).map((r) => r.value)).toEqual([61, 19, null]);
    expect(focusRow(scoreRows(skills, harder, 6.59), null)?.key).toBe("sliders");
    const rows = scoreRows(skills, easier, 6.59);
    expect(focusReason(rows[0], rows, SCORE_SCALE, "points", "what 5.6 SR maps ask for")).toBe("Your strongest skill, 22 points above what 5.6 SR maps ask for.");
  });

  it("consistency is compared like the others (#151)", () => {
    const all = [skill("aim", 83), skill("consistency", 24), skill("sliders", 90)];
    const target = { ...harder, skills: all.map((s) => ({ key: s.key, score: s.score, change: 0, at_least: null, demand: 1, maps: null, needs: null })) };
    const found = extremes(scoreRows(all, target, 6.59))!;
    expect([found.worst.key, found.best.key]).toEqual(["consistency", "sliders"]);
    expect(extremes(scoreRows(all.slice(0, 1), target, 6.59))).toBeNull();
  });

  it("explains where the number comes from", () => {
    const help = { key: "aim", label: "Jumps", summary: "", what: "W", how: "H", practise: "P" };
    const html = text(compareHover(skills[0], harder, 6.59, help));
    expect(html).toContain("aim label at 7.6★: 61 (−6)");
    expect(html).toContain("demand 6% more of this skill than maps of your 6.6★ comfort level, so 67 drops to 61");
    expect(html).toContain("W");
    expect(text(compareHover(skills[0], easier, 6.59))).toContain("5% less of this skill");
    expect(text(compareHover(skills[2], harder, 6.59))).toContain("not enough data");
  });

  it("measures consistency on the maps of the star rating picked: what to play until then", () => {
    const target = (row: Partial<Schemas["CompareSkill"]>) => ({
      ...harder,
      stars: 7.5,
      skills: [{ key: "consistency", score: null, change: null, at_least: null, demand: null, maps: 3, needs: null, ...row }],
    });
    const needs = "Play 5 more different 7★ maps (7.00–7.99★ with mods)";
    const [row] = scoreRows([skill("consistency", 40)], target({ needs }), 6.59);
    expect([row.value, row.needs]).toEqual([null, needs]);
    expect(text(row.hover)).toContain(`To get a score: ${needs}`);
    const measured = text(compareHover(skill("consistency", 40), target({ score: 55, change: 15, maps: 12 }), 6.59));
    expect(measured).toContain("consistency label at 7.5★: 55 (+15 against your comfort level)");
    expect(measured).toContain("Measured on your 12 different maps from 6.5★ to 7.5★");
  });

  it("a skill the maps haven't tested to its limit shows its lower bound, and what to play", () => {
    const needs = "play maps with longer streams or dense 1/4 sections";
    const stamina = { ...skill("stamina", null, needs, 41), score_text: "at least 41" };
    const comfort = { ...at(4.8, [], true), skills: [{ key: "stamina", score: null, change: null, at_least: null, demand: null, maps: null, needs: null }] };
    const [row] = scoreRows([stamina], comfort, 4.8);
    expect(row).toMatchObject({ value: 41, atLeast: true, needs });
    expect(text(row.hover)).toContain(`To see your full score: ${needs}`);
  });
});
