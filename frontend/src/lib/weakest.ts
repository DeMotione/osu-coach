import type { Schemas } from "../api/client";
import { useMeta, useOverview } from "../api/queries";
import { useHasAnalysis } from "./analysed";
import { extremes, scoreRows, type SkillRow, starRows } from "./skillRows";
import { pickTarget } from "./starCompare";

/** The Overview's skill rows, on the scale of its engine (Comfort Score: against maps of the comfort level). */
export function overviewRows(ov: Schemas["Overview"], help?: Schemas["SkillMeta"][]): SkillRow[] {
  if (ov.engine === "irt") return starRows(ov.skills, help);
  const target = pickTarget(ov.compare, null);
  const comfort = ov.compare.comfort ?? null;
  return target && comfort !== null ? scoreRows(ov.skills, target, comfort, help) : [];
}

/** The skill Practice suggests, the weakest one on the Overview: null when none is known, ``pending`` until it is. */
export function useWeakestSkill(): { skill: string | null; pending: boolean } {
  const analysed = useHasAnalysis();
  const ov = useOverview();
  const help = useMeta().data?.skills;
  if (!ov.data) return { skill: null, pending: analysed && ov.isPending };
  return { skill: extremes(overviewRows(ov.data, help))?.worst.key ?? null, pending: false };
}
