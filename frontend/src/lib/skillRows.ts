/** The rows of the Overview's "Current skill level": each skill's value on one scale, against the player's level. */
import type { Schemas } from "../api/client";
import { compareHover, starLevelHover, type SkillHover } from "./skillHover";

type Skill = Schemas["SkillScore"];
type SkillMeta = Schemas["SkillMeta"];

export interface SkillRow {
  key: string;
  label: string;
  /** on the scale; null: not measured yet */
  value: number | null;
  /** only known to be at least this: nothing played was hard enough to find its limit */
  atLeast: boolean;
  /** what to play to measure it, or to find its limit */
  needs: string | null;
  hover: SkillHover;
}

export interface SkillScale {
  max: number;
  ticks: number[];
  /** decimals its values are shown with */
  digits: number;
  /** what the white line stands at: the player's level, or 50 points; null: not known */
  level: number | null;
}

const finite = (v: number | null | undefined): v is number => v !== null && v !== undefined && Number.isFinite(v);

/** Star Levels: the map star rating each skill holds up on. It doesn't rate consistency (#166). */
export function starRows(skills: Skill[], help: SkillMeta[] = []): SkillRow[] {
  return skills
    .filter((s) => s.key !== "consistency")
    .map((s) => ({
      key: s.key,
      label: s.label,
      value: finite(s.stars) ? s.stars : null,
      atLeast: finite(s.stars) && s.state === "untested",
      needs: s.needs ?? null,
      hover: starLevelHover(s, help.find((h) => h.key === s.key)),
    }));
}

/** From 0 to at least 11, a step a star, with room for the highest value. */
export function starScale(rows: SkillRow[], level: number | null): SkillScale {
  const top = Math.max(level ?? 0, ...rows.map((r) => r.value ?? 0));
  const max = Math.max(11, Math.ceil(top + 0.5));
  return { max, ticks: Array.from({ length: max + 1 }, (_, i) => i), digits: 1, level };
}

/** Comfort Score: each skill's 0–100 points on maps of the star rating picked. */
export function scoreRows(skills: Skill[], target: Schemas["CompareTarget"], comfort: number, help: SkillMeta[] = []): SkillRow[] {
  return skills.map((s) => {
    const at = target.skills.find((k) => k.key === s.key);
    const bound = at?.at_least ?? (target.comfort && at?.score == null ? s.at_least : null) ?? null;
    return {
      key: s.key,
      label: s.label,
      value: at?.score ?? bound,
      atLeast: bound !== null,
      needs: at?.needs ?? s.needs ?? null,
      hover: compareHover(s, target, comfort, help.find((h) => h.key === s.key)),
    };
  });
}

export const SCORE_SCALE: SkillScale = { max: 100, ticks: [0, 25, 50, 75, 100], digits: 0, level: 50 };

/** The weakest and the strongest row whose limit is known; null with fewer than two. */
export function extremes(rows: SkillRow[]): { best: SkillRow; worst: SkillRow } | null {
  const measured = rows.filter((r) => r.value !== null && !r.atLeast);
  if (measured.length < 2) return null;
  const value = (r: SkillRow) => r.value as number;
  return {
    best: measured.reduce((a, b) => (value(b) > value(a) ? b : a)),
    worst: measured.reduce((a, b) => (value(b) < value(a) ? b : a)),
  };
}

/** The skill in focus: the one clicked, else the weakest, else the first with a value. */
export function focusRow(rows: SkillRow[], picked: string | null): SkillRow | undefined {
  return rows.find((r) => r.key === picked) ?? extremes(rows)?.worst ?? rows.find((r) => r.value !== null) ?? rows[0];
}

/** Why it is the focus: "Your weakest skill, 3.6 SR below Sliders, your strongest." ``unit``: what a gap is in ("SR");
 * ``than``: what the line stands for ("your level"). */
export function focusReason(row: SkillRow, rows: SkillRow[], scale: SkillScale, unit: string, than: string): string {
  if (row.value === null) return `Not measured yet.${row.needs ? ` ${sentence(row.needs)}` : ""}`;
  if (row.atLeast) return `Limit not found yet. ${sentence(row.needs ?? "Play harder maps with plenty of it to find it")}`;
  const shown = (v: number) => Number(v.toFixed(scale.digits)); // gaps between the numbers as shown
  const gap = (a: number, b: number) => `${Math.abs(shown(a) - shown(b)).toFixed(scale.digits)} ${unit}`;
  const found = extremes(rows);
  if (found && row.key === found.worst.key) return `Your weakest skill, ${gap(found.best.value!, row.value)} below ${found.best.label}, your strongest.`;
  const strongest = found && row.key === found.best.key ? "Your strongest skill" : "";
  if (scale.level === null) return strongest ? `${strongest}.` : "";
  const where = `${gap(row.value, scale.level)} ${row.value < scale.level ? "below" : "above"} ${than}.`;
  return strongest ? `${strongest}, ${where}` : where;
}

/** The API's advice as a sentence: a capital first, a full stop last. */
export function sentence(text: string): string {
  const t = text.trim();
  return `${t.charAt(0).toUpperCase()}${t.slice(1)}${/[.!?]$/.test(t) ? "" : "."}`;
}
