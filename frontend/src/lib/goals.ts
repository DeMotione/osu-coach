import type { Schemas } from "../api/client";
import { dayLabel, periodStart } from "./progressTime";

type Goals = Schemas["GoalsOut"];
type Goal = Schemas["GoalOut"];
type Unit = Goal["unit"];
type Skill = Schemas["SkillValue"];

const MAX_STARS = 15; // the highest target the server takes
const DAY_MS = 86_400_000;

/** A goal's number in its unit: a score as a whole number, stars (Star Levels, #129) with ``digits`` decimals: a level
 * has two, a start and a target one. */
export function goalNumber(v: number | null | undefined, unit: Unit = "score", digits = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "–";
  return v.toFixed(unit === "stars" ? digits : 0);
}

/** The same in words: "8.1 stars", "60 points". */
export function goalWords(v: number, unit: Unit = "score", digits = 1): string {
  const n = goalNumber(v, unit, digits);
  const one = Number(n) === 1;
  return `${n} ${unit === "stars" ? (one ? "star" : "stars") : one ? "point" : "points"}`;
}

/** "24 Jan 2027" */
export function dayWords(day: string): string {
  const d = periodStart(day);
  return d ? `${dayLabel(d)} ${d.getFullYear()}` : day;
}

export const dayCount = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** "Jumps", "Jumps and Accuracy", "Jumps, Accuracy and Sliders" */
export const listWords = (parts: string[]) => (parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`);

/** A target a step above ``value``: 10 points (at most 100), or half a star. */
export function nextTarget(value: number, unit: Unit = "score"): number {
  return unit === "stars" ? Math.round((value + 0.5) * 10) / 10 : Math.min(100, Math.round(value) + 10);
}

/** A score that can't go any higher: no goal can be set for it (a star level has no top). */
export const atTop = (s: Skill) => s.unit === "score" && s.value >= 100;

/** The goal a skill has: one at most (a paused one isn't followed, so the skill can get a new one). */
export const goalFor = (goals: Goals, skill: string): Goal | undefined => goals.open.find((g) => g.skill === skill && g.state !== "paused");

/** The skill "Add a goal" opens with: the one asked for, else the weakest without a goal, else the weakest. */
export function startSkill(goals: Goals, asked?: string | null): Skill | undefined {
  const can = goals.skills.filter((s) => !atTop(s)).sort((a, b) => a.score - b.score);
  return can.find((s) => s.key === asked) ?? can.find((s) => !goalFor(goals, s.key)) ?? can[0];
}

/** A target as the server keeps it: one decimal. */
export const roundTarget = (target: number) => Math.round(target * 10) / 10;

/** Why a goal can't be set, checked before anything is sent: an old goal is only removed for one that can be added. */
export function goalProblem(skill: Skill, target: number, deadline: string, today: string): string | null {
  const stars = skill.unit === "stars";
  const top = stars ? MAX_STARS : 100;
  if (!Number.isFinite(target) || roundTarget(target) <= skill.value)
    return `Choose a target above ${goalNumber(skill.value, skill.unit, 2)}, your ${stars ? "level" : "score"} in ${skill.label.toLowerCase()} now.`;
  if (target > top) return `Choose a target of at most ${goalWords(top, skill.unit, 0)}.`;
  if (deadline < today) return "Choose a date that isn't over yet.";
  return null;
}

/** What is left, and how fast: "0.55 stars to go, about 0.14 stars a week." */
export function paceWords(skill: Skill, target: number, deadline: string, today: string): string {
  const left = roundTarget(target) - skill.value;
  const days = Math.round(((periodStart(deadline)?.getTime() ?? 0) - (periodStart(today)?.getTime() ?? 0)) / DAY_MS);
  const words = (v: number) => (skill.unit === "stars" ? goalWords(v, "stars", 2) : `${Number(v.toFixed(1))} points`);
  if (days < 7) return `${words(left)} to go ${days === 0 ? "today" : `in ${dayCount(days)}`}.`;
  return `${words(left)} to go, about ${words(left / (days / 7))} a week.`;
}

/** Why a removed goal can't be added again with its target and date (the server refuses it); null: it can. */
export function cannotReturn(goal: Goal): string | null {
  if (goal.state === "paused") return "It was paused, so it can't be added again.";
  if (goal.days_left < 0) return "Its date is over, so it can't be added again.";
  if (goal.current === null) return "The skill has no level now, so it can't be added again.";
  if (goal.current >= goal.target) return "You are already past its target, so it can't be added again.";
  return null;
}

/** What the page answers first: the open goals that end next and in how many days; only overdue ones are left:
 * those (``days`` below 0, the one over last). Paused goals aren't counted; null: no goal is followed. */
export function nextGoals(open: Goal[]): { days: number; goals: Goal[] } | null {
  const followed = open.filter((g) => g.state !== "paused");
  if (!followed.length) return null;
  const ahead = followed.map((g) => g.days_left).filter((d) => d >= 0);
  const days = ahead.length ? Math.min(...ahead) : Math.max(...followed.map((g) => g.days_left));
  return { days, goals: followed.filter((g) => g.days_left === days) };
}

/** A reached goal day by day: its start on the day it was set, the days played until it was reached, and its target on
 * the day it was. Only the target when nothing before it is known. */
export function goalStory(goal: Goal, points: Schemas["HistoryPoint"][] = []): { day: string; value: number }[] {
  const end = goal.done ?? goal.deadline;
  const between = points.flatMap((p) => (p.score !== null && p.day > goal.created && p.day < end ? [{ day: p.day, value: p.score }] : []));
  const start = goal.start === null ? [] : [{ day: goal.created, value: goal.start }];
  return [...start, ...between, { day: end, value: goal.target }];
}

/** How a goal was reached: "Jumps went from 6.5 to 7.1 stars in 12 days, 3 days early." */
export function goalFeat(goal: Goal): string {
  const time = (day: string) => periodStart(day)?.getTime() ?? 0;
  const end = goal.done ?? goal.deadline;
  const took = Math.round((time(end) - time(goal.created)) / DAY_MS);
  const early = Math.round((time(goal.deadline) - time(end)) / DAY_MS);
  const target = goalWords(goal.target, goal.unit);
  const rose = goal.start !== null && goalNumber(goal.start, goal.unit) !== goalNumber(goal.target, goal.unit);
  const what = rose ? `went from ${goalNumber(goal.start, goal.unit)} to ${target}` : `reached ${target}`;
  const when = took > 0 ? `in ${dayCount(took)}` : "on the day you set the goal";
  return `${goal.label} ${what} ${when}${took > 0 && early > 0 ? `, ${dayCount(early)} early` : ""}.`;
}
