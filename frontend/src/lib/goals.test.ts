import { describe, expect, it } from "vitest";

import type { Schemas } from "../api/client";
import { atTop, cannotReturn, dayWords, goalFeat, goalFor, goalNumber, goalProblem, goalStory, goalWords, listWords, nextGoals, nextTarget, paceWords, startSkill } from "./goals";

type Goal = Schemas["GoalOut"];
type Skill = Schemas["SkillValue"];

const goal = (skill: string, state: Goal["state"], extra: Partial<Goal> = {}) =>
  ({ skill, state, target: 78, current: 60, unit: "score", deadline: "2026-11-15", days_left: 5, ...extra }) as Goal;
const skill = (key: string, label: string, score: number, value = score, unit: Skill["unit"] = "score"): Skill => ({ key, label, score, value, unit });
const goals = (skills: Skill[], open: Goal[]) => ({ skills, open }) as Schemas["GoalsOut"];

describe("the skills a goal can be set for", () => {
  it("knows the goal a skill has: a paused one doesn't count", () => {
    const g = goals([], [goal("aim", "behind"), goal("stamina", "paused")]);
    expect(goalFor(g, "aim")?.state).toBe("behind");
    expect(goalFor(g, "stamina")).toBeUndefined();
    expect(goalFor(g, "speed")).toBeUndefined();
  });

  it("can't go above a score of 100; a star level has no top", () => {
    expect(atTop(skill("sliders", "Sliders", 100))).toBe(true);
    expect(atTop(skill("aim", "Jumps", 99))).toBe(false);
    expect(atTop(skill("speed", "Tapping speed", 100, 9.9, "stars"))).toBe(false);
  });

  it("opens with the skill asked for, else the weakest without a goal, else the weakest", () => {
    const skills = [skill("aim", "Jumps", 40), skill("accuracy", "Accuracy", 30), skill("speed", "Tapping speed", 60), skill("sliders", "Sliders", 100)];
    const open = [goal("accuracy", "on track")];
    expect(startSkill(goals(skills, open))?.key).toBe("aim");
    expect(startSkill(goals(skills, open), "speed")?.key).toBe("speed");
    expect(startSkill(goals(skills, open), "accuracy")?.key).toBe("accuracy"); // it has a goal: to change it
    expect(startSkill(goals(skills, open), "nonsense")?.key).toBe("aim");
    expect(startSkill(goals(skills, open), "sliders")?.key).toBe("aim"); // already at 100
    expect(startSkill(goals(skills.slice(1, 2), open))?.key).toBe("accuracy");
    expect(startSkill(goals([], []))).toBeUndefined();
  });
});

describe("goal values", () => {
  it("shows a score as a whole number and stars as a star rating (#129)", () => {
    expect(goalNumber(40.4)).toBe("40");
    expect(goalNumber(6.8, "stars")).toBe("6.8");
    expect(goalNumber(6.834, "stars", 2)).toBe("6.83");
    expect(goalNumber(null, "stars")).toBe("–");
    expect(goalWords(12)).toBe("12 points");
    expect(goalWords(1)).toBe("1 point");
    expect(goalWords(0.42, "stars", 2)).toBe("0.42 stars");
  });

  it("steps a target 10 points or half a star up", () => {
    expect(nextTarget(41.6)).toBe(52);
    expect(nextTarget(95)).toBe(100);
    expect(nextTarget(6.83, "stars")).toBe(7.3);
  });

  it("writes days and lists in words", () => {
    expect(dayWords("2027-01-05")).toBe("5 Jan 2027");
    expect(listWords(["Jumps"])).toBe("Jumps");
    expect(listWords(["Jumps", "Accuracy", "Sliders"])).toBe("Jumps, Accuracy and Sliders");
  });
});

describe("checking a goal before it is sent", () => {
  const aim = skill("flow_aim", "Spaced streams", 60, 7.65, "stars");
  const check = (target: number, deadline = "2027-01-24") => goalProblem(aim, target, deadline, "2026-12-27");

  it("refuses what the server would: too low (as it rounds), too high, a date that is over", () => {
    expect(check(5)).toBe("Choose a target above 7.65, your level in spaced streams now.");
    expect(check(7.6)).not.toBeNull();
    expect(check(NaN)).not.toBeNull();
    expect(check(7.7)).toBeNull();
    expect(goalProblem({ ...aim, value: 7.72 }, 7.74, "2027-01-24", "2026-12-27")).not.toBeNull(); // kept as 7.7
    expect(check(16)).toBe("Choose a target of at most 15 stars.");
    expect(check(8, "2026-12-26")).toBe("Choose a date that isn't over yet.");
    expect(check(8, "2026-12-27")).toBeNull();
    expect(goalProblem(skill("aim", "Jumps", 90), 101, "2027-01-24", "2026-12-27")).toBe("Choose a target of at most 100 points.");
  });

  it("says how much is left and how fast that is", () => {
    expect(paceWords(aim, 8.2, "2027-01-24", "2026-12-27")).toBe("0.55 stars to go, about 0.14 stars a week.");
    expect(paceWords(aim, 8.2, "2026-12-30", "2026-12-27")).toBe("0.55 stars to go in 3 days.");
    expect(paceWords(aim, 8.2, "2026-12-27", "2026-12-27")).toBe("0.55 stars to go today.");
    expect(paceWords(skill("aim", "Jumps", 50), 60, "2027-01-24", "2026-12-27")).toBe("10 points to go, about 2.5 points a week.");
  });
});

describe("the page's answer", () => {
  it("is the open goals that end next", () => {
    const next = nextGoals([goal("aim", "on track", { days_left: 28 }), goal("speed", "behind", { days_left: 40 }), goal("accuracy", "on track", { days_left: 28 }), goal("reading", "overdue", { days_left: -3 }), goal("sliders", "paused", { days_left: 1 })]);
    expect([next?.days, next?.goals.map((g) => g.skill)]).toEqual([28, ["aim", "accuracy"]]);
  });

  it("is the goal over last when only overdue ones are left, and none for paused ones", () => {
    expect(nextGoals([goal("aim", "overdue", { days_left: -9 }), goal("speed", "overdue", { days_left: -2 })])?.goals.map((g) => g.skill)).toEqual(["speed"]);
    expect(nextGoals([goal("aim", "paused")])).toBeNull();
    expect(nextGoals([])).toBeNull();
  });
});

describe("bringing a removed goal back", () => {
  it("knows which ones the server won't take again", () => {
    expect(cannotReturn(goal("aim", "on track"))).toBeNull();
    expect(cannotReturn(goal("aim", "behind", { days_left: 0 }))).toBeNull();
    expect(cannotReturn(goal("aim", "overdue", { days_left: -1 }))).toMatch(/date is over/);
    expect(cannotReturn(goal("aim", "paused", { current: null }))).toMatch(/paused/);
    expect(cannotReturn(goal("aim", "no data", { current: null }))).toMatch(/no level/);
    expect(cannotReturn(goal("aim", "done", { current: 80 }))).toMatch(/past its target/);
  });
});

describe("the story of a reached goal (#231)", () => {
  const reached = (extra = {}) => goal("aim", "done", { label: "Jumps", unit: "stars", start: 6.5, target: 7.1, created: "2026-11-20", deadline: "2026-12-20", done: "2026-11-26", ...extra });
  const points = [["2026-11-18", 6.9], ["2026-11-20", 6.6], ["2026-11-22", 6.7], ["2026-11-24", null], ["2026-11-25", 6.9], ["2026-11-26", 7.2], ["2026-12-01", 5.5]]
    .map(([day, score]) => ({ day: day as string, score: score as number | null }));

  it("goes from the start over the days played to the target, and leaves out what came before and after", () => {
    expect(goalStory(reached(), points)).toEqual([
      { day: "2026-11-20", value: 6.5 }, { day: "2026-11-22", value: 6.7 }, { day: "2026-11-25", value: 6.9 }, { day: "2026-11-26", value: 7.1 },
    ]);
  });

  it("is only the start and the target without days between them, and only the target without a start", () => {
    expect(goalStory(reached({ done: "2026-11-20" }), points).map((s) => s.value)).toEqual([6.5, 7.1]);
    expect(goalStory(reached({ start: null })).map((s) => s.value)).toEqual([7.1]);
  });

  it("is told in one sentence", () => {
    expect(goalFeat(reached())).toBe("Jumps went from 6.5 to 7.1 stars in 6 days, 24 days early.");
    expect(goalFeat(reached({ done: "2026-11-20" }))).toBe("Jumps went from 6.5 to 7.1 stars on the day you set the goal.");
    expect(goalFeat(reached({ start: 7.1, done: "2026-12-21" }))).toBe("Jumps reached 7.1 stars in 31 days.");
    expect(goalFeat(reached({ unit: "score", start: 52, target: 60, done: "2026-11-21" }))).toBe("Jumps went from 52 to 60 points in 1 day, 29 days early.");
  });
});
