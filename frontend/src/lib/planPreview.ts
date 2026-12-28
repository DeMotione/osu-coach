/** What Show maps would change: the maps on screen against the choices not searched for yet. Worked out from the rows
 * themselves, so nothing is searched; what only a search can tell (the skills to check) is not marked. */
import type { Schemas } from "../api/client";
import type { RecommendationOptions } from "../components/RecommendationControls";
import type { PlaylistControls } from "./playlist";

type MapRow = Schemas["MapRow"];

/** How far a map's stars may be from its step's target (the backend's STAR_WINDOW). */
const STAR_WINDOW = 0.2;

/** What a search looks for: the skill, the stars of the Comfort step (null: not known), the approach rates (null: any)
 * and how much a map must train the skill at least. */
export interface Search {
  skill: string;
  stars: number | null;
  ar: [number, number] | null;
  relevance: number;
  /** the mods it may use */
  mods: { HR: boolean; HD: boolean; DT: boolean };
}

/** The approach rates a choice keeps to: around the level (with mods: any), any, or "9.2-9.8". */
function arOf(o: RecommendationOptions, level: [number, number] | null): [number, number] | null {
  const m = /^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/.exec(o.ar ?? "");
  if (m) return [Number(m[1]), Number(m[2])];
  return o.ar === "any" || o.allow_hr || o.allow_hd || o.adjustable_dt ? null : level;
}

function typedRating(o: RecommendationOptions, skill: string): number | undefined {
  try {
    const v: unknown = o.ratings ? (JSON.parse(o.ratings) as Record<string, unknown>)[skill] : undefined;
    return typeof v === "number" ? v : undefined;
  } catch {
    return undefined;
  }
}

/** The stars the maps are picked around, as the backend works them out: Star Levels has them ready for each skill,
 * Comfort Score moves the comfort level by the skill's rating. */
function starsOf(o: RecommendationOptions, skill: string, c: PlaylistControls): number | null {
  if (c.levels) return c.levels[skill] ?? c.comfort;
  const rating = typedRating(o, skill) ?? c.measured[skill];
  return rating === undefined ? null : (o.comfort ?? c.comfort) + ((o.kappa ?? 0.5) * (rating - 50)) / 50;
}

export function searchOf(o: RecommendationOptions, controls: PlaylistControls, levelAr: [number, number] | null): Search {
  const skill = o.skill ?? controls.skill;
  return {
    skill,
    stars: starsOf(o, skill, controls),
    ar: arOf(o, levelAr),
    relevance: o.min_relevance ?? 0.3,
    mods: { HR: !!o.allow_hr, HD: !!o.allow_hd, DT: !!o.adjustable_dt },
  };
}

/** The search in words, each with whether it differs from the one the maps on screen were picked by. */
export function searchWords(next: Search, now: Search): { text: string; changed: boolean }[] {
  const text = (s: Search) => [
    s.stars === null ? "your level" : `${s.stars.toFixed(2)} stars`,
    s.ar ? `AR ${s.ar[0].toFixed(1)} to ${s.ar[1].toFixed(1)}` : "any AR",
    `relevance ${s.relevance} or more`,
  ];
  const before = text(now);
  return text(next).map((t, i) => ({ text: t, changed: t !== before[i] }));
}

/** Why a map on screen would leave the list with the choices made; null: nothing says it would. ``target``: the stars
 * its step was picked around. */
export function leaves(map: MapRow, target: number | null | undefined, next: Search, now: Search): string | null {
  if (next.skill !== now.skill) return "Other skill";
  if (next.ar && map.ar !== null) {
    if (map.ar > next.ar[1]) return `AR ${map.ar.toFixed(1)} is too high`;
    if (map.ar < next.ar[0]) return `AR ${map.ar.toFixed(1)} is too low`;
  }
  if (map.stars !== null && target != null && next.stars !== null && now.stars !== null && next.stars !== now.stars) {
    const off = map.stars - (target + next.stars - now.stars);
    if (off > STAR_WINDOW) return "Too hard now";
    if (off < -STAR_WINDOW) return "Too easy now";
  }
  if (map.relevance != null && next.relevance > now.relevance && map.relevance < next.relevance) return "Trains it too little";
  if ((["HR", "HD", "DT"] as const).some((mod) => map.mods.includes(mod) && !next.mods[mod])) return "Uses mods you turned off";
  return null;
}
