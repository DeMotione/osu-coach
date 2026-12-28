/** What a skill's row on the Overview says when it is pointed at: how its number comes about and what raises it. */
import type { Schemas } from "../api/client";
import { changeLabel, starLabel } from "./starCompare";

type Skill = Schemas["SkillScore"];
type SkillMeta = Schemas["SkillMeta"];
type CompareTarget = Schemas["CompareTarget"];

export interface SkillHover {
  title: string;
  /** one plain line: what the skill is */
  summary?: string;
  lines: string[];
}

/** The hover of a bar on the comparison chart: the score at the star rating picked, how it comes from the comfort-level
 * score, the player's numbers and (with the skill's help text) what the skill is and what raises it. */
export function compareHover(s: Skill, target: CompareTarget, comfort: number, help?: SkillMeta, engine = "comfort"): SkillHover {
  // what the skill measures depends on the engine (Star-Scale IRT: the notes failed against their difficulty)
  if (help && engine === "irt" && help.irt_what) help = { ...help, what: help.irt_what };
  const lines: string[] = [];
  const done = (title: string, summary = false): SkillHover => ({ title: `${s.label} at ${at}: ${title}`, summary: summary ? help?.summary : undefined, lines });
  const at = starLabel(target.stars);
  const row = target.skills.find((k) => k.key === s.key);
  // measured on the player's own maps of that star rating (consistency), not moved from the comfort-level score
  if (row && row.maps !== null) {
    if (row.score === null) {
      if (row.needs) lines.push(`To get a score: ${row.needs}`);
      if (help) lines.push(help.what);
      return done("Not measured yet");
    }
    const vs = s.score === null || target.comfort ? "" : ` (${changeLabel(row.change ?? 0)} against your comfort level)`;
    if (help) lines.push(help.what);
    lines.push(`Measured on your ${row.maps} different maps from ${starLabel(target.stars - 1)} to ${at} (the closer to ${at}, the more a map counts); the more maps you play there, the more reliable it is.`);
    if (help) lines.push(`To raise it: ${help.practise}`);
    return done(`${row.score.toFixed(0)}${vs}`, true);
  }
  if (!row || row.score === null || s.score === null) {
    // no score: what to play to get one (or, with a lower bound, to see the full score)
    if (s.needs) lines.push(`${s.at_least !== null ? "To see your full score" : "To get a score"}: ${s.needs}`);
    if (help) lines.push(help.what);
    return done(s.score_text);
  }
  const change = row.change ?? 0;
  if (help) lines.push(help.what);
  lines.push(`Points from 0 to 100: 50 = what maps at your ${starLabel(comfort)} comfort level ask for (assumed from ranked maps, not compared with other players), higher = stronger.`);
  const bound = row.at_least !== null; // a lower bound: everything played of the skill was held
  if (bound) lines.push(`You almost never fail it on any map you played, so it is at least this${row.score < 100 ? ": harder maps could show it's higher" : ""}.`);
  if (target.comfort) lines.push(`${at} is your comfort level: the score above.`);
  else if (engine === "irt" && !bound) {
    lines.push(`Harder maps take points off, about 20 a star around 50 (Star Levels): ${s.score.toFixed(0)} on maps of your ${starLabel(comfort)} level, ${row.score.toFixed(0)} on ${at} maps.`);
  } else if (engine !== "irt" && row.demand !== null) {
    const more = Math.round(Math.abs(row.demand - 1) * 100);
    const what = `Typical ${at} maps demand ${more}% ${row.demand >= 1 ? "more" : "less"} of this skill than maps of your ${starLabel(comfort)} comfort level`;
    lines.push(
      Math.round(change) === 0
        ? `${what}, so ${s.score.toFixed(0)} stays at ${row.score.toFixed(0)}.`
        : `${what}, so ${s.score.toFixed(0)} ${change < 0 ? "drops" : "rises"} to ${row.score.toFixed(0)}.`,
    );
  }
  lines.push(`You: ${s.facts.join("; ")}`);
  if (help) lines.push(`To raise it: ${help.practise}`);
  return done(`${row.score.toFixed(0)}${target.comfort ? "" : ` (${changeLabel(change)})`}`, true);
}

/** Star-Scale IRT: what "holds up on X★ maps" means for a skill. */
export function holdsUpMeaning(key: string, at: string): string {
  return key === "accuracy"
    ? `you'd hit about 90 in 100 of its single notes as 300s on typical ${at} maps made like the ones you play`
    : `you'd fail only about 2 in 100 of its notes on typical ${at} maps made like the ones you play`;
}

/** An IRT ability in units players know: "≈ 221 BPM", "≈ 90% 300s at OD 8.0", "≈ AR 9.6"; "" without one. */
export function naturalLabel(s: Skill): string {
  const n = s.natural;
  if (n === null || n === undefined || !(s.state === "measured" || s.state === "provisional")) return "";
  if (s.natural_unit === "BPM") return `≈ ${n.toFixed(0)} BPM`;
  if (s.natural_unit === "OD") return `≈ 90% 300s at OD ${n.toFixed(1)}`;
  if (s.natural_unit === "AR") return `≈ AR ${n.toFixed(1)}`;
  return "";
}

const star1 = (v: number) => `${v.toFixed(1)}★`;
const finite = (v: number | null | undefined): v is number => v !== null && v !== undefined && Number.isFinite(v);

/** The hover of a skill under Star Levels: the map star rating it holds up on and what that means, its range, the
 * player's numbers and what raises it. */
export function starLevelHover(s: Skill, help?: SkillMeta): SkillHover {
  if (help?.irt_what) help = { ...help, what: help.irt_what };
  const lines: string[] = [];
  if (!finite(s.stars)) {
    if (s.needs) lines.push(`To get a level: ${s.needs}`);
    if (help) lines.push(help.what);
    return { title: `${s.label}: ${s.score_text}`, lines };
  }
  const bound = s.state === "untested";
  lines.push(`"Holds up": ${holdsUpMeaning(s.key, star1(s.stars))}.`);
  const nat = naturalLabel(s);
  if (!bound && finite(s.stars_low) && finite(s.stars_high)) {
    const provisional = s.state === "provisional" ? " (a rough estimate: not many of its notes near your limit yet)" : "";
    lines.push(`Likely between ${star1(s.stars_low)} and ${star1(s.stars_high)}${provisional}${nat ? `; ${nat}` : ""}.`);
  }
  if (bound)
    lines.push(`You almost never fail it on any map you played, so its limit isn't found yet: it holds up on ${star1(s.stars)} maps and maybe much harder ones.`);
  lines.push(`You: ${s.facts.join("; ")}`);
  if (bound && s.needs) lines.push(`To find its limit: ${s.needs}`);
  if (help) lines.push(help.what, `To raise it: ${help.practise}`);
  return { title: `${s.label}: ${bound ? `${star1(s.stars)}+ (limit not found yet)` : `holds up on ${star1(s.stars)} maps`}`, summary: help?.summary, lines };
}
