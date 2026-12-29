/** Where the app opens, and where the addresses of the pages before the redesign lead now. */
import { Navigate, useSearchParams } from "react-router";

import { useAnalysisStatus } from "../api/queries";
import { useHasAnalysis } from "../lib/analysed";

/** "/" and the logo: Overview once replays were analysed, until then Replays, where it starts. */
export function StartPage() {
  const status = useAnalysisStatus();
  const has = useHasAnalysis();
  if (status.isPending) return null;
  return <Navigate to={has ? "/overview" : "/replays"} replace />;
}

const to = (path: string, params: URLSearchParams) => (params.size ? `${path}?${params.toString()}` : path);

/** Goals & Training: its playlist is on Practice (the skill and the weak spot stay), its goals on Goals. */
export function OldSkillsPage() {
  const [params] = useSearchParams();
  if (params.get("tab") !== "playlist") return <Navigate to="/goals" replace />;
  const kept = new URLSearchParams(params);
  kept.delete("tab");
  return <Navigate to={to("/practice", kept)} replace />;
}

/** Play Goals: a tab of Practice each, with everything a link to one carries (the replay, the map, the mods). */
export function OldPlayGoalsPage() {
  const [params] = useSearchParams();
  const kept = new URLSearchParams(params);
  if (!kept.has("tab")) kept.set("tab", "fc");
  return <Navigate to={to("/practice", kept)} replace />;
}
