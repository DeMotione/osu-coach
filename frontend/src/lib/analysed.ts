import { useAnalysisStatus } from "../api/queries";

/** Whether replays were analysed: until then the analysis pages have nothing to show. At start-up the last
 * analysis counts while it is shown from its snapshot (#97). */
export function useHasAnalysis(): boolean {
  const status = useAnalysisStatus();
  return !!status.data && (status.data.profile_replays !== null || !!status.data.snapshot_at);
}
