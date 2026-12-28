/** Come back: how the maps of a plan went that were played since it was made. */
import type { Schemas } from "../api/client";
import { dayOf } from "./dateRange";
import { periodLabel } from "./progressTime";
import { ENOUGH_PLAYS } from "./sinceLast";

type Play = Schemas["AnalysedReplay"];
type Stage = Pick<Schemas["PlaylistStage"], "stage" | "maps">;

const pad = (n: number) => String(n).padStart(2, "0");

/** "26 Dec 19:22" on this computer's clock (the year too when it is long ago). */
export function dayTime(iso: string | null | undefined, today = new Date()): string {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return "–";
  return `${periodLabel(dayOf(d.toISOString()), today)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export interface PlanPlay extends Play {
  row: Schemas["MapRow"];
  /** the step it is from: "Warm-up" */
  stage: string;
}

const since = (plays: Play[], made: string) => plays.filter((p) => p.played_at !== null && Date.parse(p.played_at) > Date.parse(made));

/** The plays of the plan's maps since it was made, in its steps' order and then as they were played. A map in several
 * steps is listed once, where it is on screen (``shown``) or else in the first. */
export function planPlays(stages: Stage[], plays: Play[], made: string, shown?: ReadonlyMap<string, { maps: { md5: string }[] }>): PlanPlay[] {
  const recent = since(plays, made).sort((a, b) => Date.parse(a.played_at!) - Date.parse(b.played_at!));
  const seen = new Set<string>();
  const place = new Map([...(shown ?? [])].reverse().flatMap(([stage, s]) => s.maps.map((m) => [m.md5, stage] as const)));
  return stages.flatMap((st) =>
    st.maps.flatMap((row) => {
      if (seen.has(row.md5) || (place.get(row.md5) ?? st.stage) !== st.stage) return []; // the same map with other mods, or in two steps
      seen.add(row.md5);
      return recent.filter((p) => p.beatmap_md5 === row.md5).map((p) => ({ ...p, row, stage: st.stage }));
    }),
  );
}

/** "4 new plays, 16 more to compare.": all the plays since the plan was made count, not only the plan's maps. */
export function playsText(plays: Play[], made: string): string {
  const n = since(plays, made).length;
  const more = ENOUGH_PLAYS - n;
  return `${n} new ${n === 1 ? "play" : "plays"}${more > 0 ? `, ${more} more to compare.` : ": enough to compare your skill before and after."}`;
}

/** "ANiMA got better: 4 misses, then 2.": the map whose misses went down the most; null: none did. */
export function betterText(plays: PlanPlay[]): string | null {
  let best: { title: string; from: number; to: number } | null = null;
  for (const md5 of new Set(plays.map((p) => p.row.md5))) {
    const own = plays.filter((p) => p.row.md5 === md5 && p.misses !== null);
    if (own.length < 2) continue;
    const [from, to] = [own[0].misses!, own[own.length - 1].misses!];
    if (from > to && (!best || from - to > best.from - best.to)) best = { title: own[0].row.title, from, to };
  }
  return best && `${best.title} got better: ${best.from} ${best.from === 1 ? "miss" : "misses"}, then ${best.to || "none"}.`;
}
