import { useEffect, useRef, useState } from "react";

import { useJobs } from "../api/jobs";
import { useModal } from "../lib/dialog";
import { formatDuration, formatLeft, useSecondsLeft } from "../lib/eta";
import { int } from "../lib/format";
import { AnalysingArt } from "./AnalysingArt";
import { Progress } from "./ui";

/** Seconds since an ISO time, updated every second while ``on``. */
function useElapsed(since: string | undefined, on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [on]);
  return since ? Math.max(0, (now - Date.parse(since)) / 1000) : 0;
}

/** Whether the work ``id`` (null: none) has gone on for ``ms``: a cover for work that is often over at once doesn't
 * flash. */
function useLasting(id: string | null, ms: number): boolean {
  const [lasted, setLasted] = useState<string | null>(null);
  useEffect(() => {
    if (id === null) return;
    const timer = window.setTimeout(() => setLasted(id), ms);
    return () => window.clearTimeout(timer);
  }, [id, ms]);
  return id !== null && lasted === id;
}

/** How long the skills may take to be recalculated before the cover shows: past the jobs' first polls, so a quick
 * one (Comfort Score: a moment) is seen to end before it would. */
export const RATINGS_COVER_MS = 1000;

/**
 * Covers the app while an analysis the player started runs (not the one osu! coach starts by itself for a new
 * play), and while the skills are recalculated after the rating engine was switched (#157): the pages would show the
 * old numbers until it ends anyway. It closes by itself when the work ends.
 */
export function AnalysisLock() {
  const { jobs } = useJobs();
  const job = jobs.analysis;
  const running = job?.kind === "analysis" && job.status === "running" && !job.automatic ? job : undefined;
  const ratingsJob = jobs.ratings;
  const ratings = useLasting(ratingsJob?.kind === "ratings" && ratingsJob.status === "running" ? ratingsJob.id : null, RATINGS_COVER_MS);
  const ref = useRef<HTMLDialogElement>(null);
  const paced = useSecondsLeft(running ? running.id : null, running?.progress);
  const elapsed = useElapsed(running?.created_at, !!running);

  useModal(ref, !!running || ratings);

  const estimate = running?.estimate_seconds ?? null;
  // the pace once the progress tells it, until then what was expected at the start
  const left = paced ?? (estimate !== null ? Math.max(0, estimate - elapsed) : null);
  return (
    <dialog
      ref={ref}
      className="analysis-lock"
      aria-labelledby="analysis-lock-title"
      aria-describedby="analysis-lock-text"
      onCancel={(e) => e.preventDefault() /* Esc: the analysis goes on, so does this screen */}
    >
      {running && (
        <div className="analysis-lock__body">
          <AnalysingArt />
          <h2 id="analysis-lock-title">Analysing your replays</h2>
          <p id="analysis-lock-text" className="analysis-lock__text">
            Sit back and relax: grab a drink and give your wrists a stretch.
            {running.replays ? ` osu! coach is going through ${int(running.replays)} replays` : " osu! coach is going through your replays"}
            {estimate !== null ? `, which takes ${formatDuration(estimate)}.` : "."} This screen closes by itself when it is done.
          </p>
          <Progress
            value={running.progress}
            text={running.message || "Working…"}
            right={running.progress !== null && running.progress !== undefined ? `${Math.round(running.progress * 100)}%` : undefined}
          />
          <p className="analysis-lock__left" aria-live="polite">
            {left !== null ? (left < 1 && running.progress === 1 ? "Almost done…" : formatLeft(left)) : "Getting ready…"}
          </p>
          <p className="small muted">
            Closing osu! coach stops the analysis. The replays analysed so far are kept, so the next time is quicker.
          </p>
        </div>
      )}
      {!running && ratings && (
        <div className="analysis-lock__body">
          <AnalysingArt />
          <h2 id="analysis-lock-title">Recalculating your skills</h2>
          <p id="analysis-lock-text" className="analysis-lock__text">
            osu! coach is measuring your skills again with the rating engine you chose, from the replays already
            analysed. This screen closes by itself when it is done.
          </p>
          <Progress value={null} text={ratingsJob?.message || "Working…"} />
        </div>
      )}
    </dialog>
  );
}
