import { useQueries } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { api, type Schemas, unwrap } from "../api/client";
import { useJob } from "../api/jobs";
import { useAnalysedReplays, useSettings } from "../api/queries";
import { useHasAnalysis } from "../lib/analysed";
import { dayOf } from "../lib/dateRange";
import { int, mapName, NONE, pct } from "../lib/format";
import { betterText, type PlanPlay, planPlays, playsText } from "../lib/planPlays";
import { MapName } from "./MapTable";
import { Alert, Button, ButtonLink, type Column, DataTable, IconRefresh, JobStatus, SectionHead } from "../shared";

type Result = Schemas["ProgressPlay"]["result"];

const RESULT: Record<Result, string> = { "full combo": "Full combo", passed: "Passed", failed: "Failed" };

/** Step 5 of the plan: analyses what was played, and how the plan's maps went since it was made (``made``). */
export function ComeBack({ stages, shown, made }: {
  stages: Schemas["PlaylistStage"][];
  /** the maps each step shows now: a map in several steps counts where it is on screen */
  shown: ReadonlyMap<string, { maps: Schemas["MapRow"][] }>;
  made: string | undefined;
}) {
  const settings = useSettings().data;
  const analysed = useHasAnalysis();
  const replays = useAnalysedReplays(analysed);
  const scan = useJob("scan");
  const analysis = useJob("analysis");
  const [asked, setAsked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = scan.running || analysis.running;
  const plays = useMemo(() => (made ? planPlays(stages, replays.data ?? [], made, shown) : []), [stages, replays.data, made, shown]);

  // what the Replays page does with its two buttons: look for new replays, then analyse with the choices made there
  const analyse = async () => {
    if (!settings) return;
    setAsked(true);
    setError(null);
    const found = await scan.run(() =>
      unwrap(api.POST("/api/library/scan", { body: {
        mode: settings.source_mode, folders: settings.folders.split("\n").map((f) => f.trim()).filter(Boolean), files: [],
      } })),
    );
    if (!found) return;
    try {
      await finished(found.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return;
    }
    await analysis.run(() =>
      unwrap(api.POST("/api/analysis", { body: {
        player: settings.player ?? null, latest: settings.latest, date_range: settings.date_range,
        date_from: settings.date_from, date_to: settings.date_to,
      } })),
    );
  };

  return (
    <section className="card plan-step">
      <SectionHead
        title="Come back"
        actions={
          <Button disabled={busy || !settings} onClick={() => void analyse()}>
            <IconRefresh /> Analyse what I played
          </Button>
        }
      />
      <p className="plan-step__text">
        Play a few maps, then see how each one went. After about 20 new plays you also see your skill before and after.
      </p>
      {asked && (error ? <Alert tone="bad">{error}</Alert> : <><JobStatus job={scan.job} error={scan.error} /><JobStatus job={analysis.job} error={analysis.error} /></>)}
      {plays.length > 0 && made ? (
        <Played plays={plays} text={playsText(replays.data ?? [], made)} />
      ) : (
        asked && !busy && !error && !scan.error && !analysis.error && !replays.isFetching && <p className="plan-step__text">None of these maps were played yet.</p>
      )}
    </section>
  );
}

/** Waits for a job to end; the message of one that failed is thrown. */
async function finished(id: string): Promise<void> {
  for (;;) {
    const job = await unwrap(api.GET("/api/jobs/{job_id}", { params: { path: { job_id: id } } }));
    if (job.status === "succeeded") return;
    if (job.status !== "running") throw new Error(job.error ?? "The search for new replays was stopped.");
    await new Promise((done) => window.setTimeout(done, 400));
  }
}

function Played({ plays, text }: { plays: PlanPlay[]; text: string }) {
  const results = useResults(plays);
  const [picked, setPicked] = useState<string | null>(null);
  const chosen = plays.find((p) => p.key === picked) ?? plays[0];
  const better = betterText(plays);
  const columns: Column<PlanPlay>[] = [
    { key: "map", header: "Map", cell: (p) => <MapName map={p.row} />, value: (p) => mapName(p.row) },
    { key: "list", header: "List", cell: (p) => <span className="plan-plays__list">{p.stage}</span>, value: (p) => p.stage },
    { key: "acc", header: "Accuracy", cell: (p) => pct(p.accuracy, 2), value: (p) => p.accuracy, align: "right" },
    { key: "miss", header: "Misses", cell: (p) => int(p.misses), value: (p) => p.misses, align: "right" },
    {
      key: "result", header: "Result", align: "right", value: (p) => results(p) ?? null,
      cell: (p) => {
        const r = results(p);
        return r ? <span className={r === "full combo" ? "plan-plays__fc" : undefined}>{RESULT[r]}</span> : NONE;
      },
    },
  ];
  return (
    <div className="plan-plays">
      <DataTable label="Maps of the plan you played" rows={plays} columns={columns} rowKey={(p) => p.key} colgroup
        selected={chosen.key} onSelect={(p) => p && setPicked(p.key)} />
      <div className="plan-plays__foot">
        <p><strong>{text}</strong> {better}</p>
        <ButtonLink variant="white" to={`/check?path=${encodeURIComponent(chosen.path)}`}>Detailed map analysis</ButtonLink>
      </div>
    </div>
  );
}

/** How a play ended, from the plays of its day (Progress' list): the analysed replays don't say. */
function useResults(plays: PlanPlay[]): (play: PlanPlay) => Result | undefined {
  const days = [...new Set(plays.map((p) => dayOf(p.played_at!)))];
  const found = useQueries({
    queries: days.map((key) => ({
      queryKey: ["progress", "plays", "day", key, "plan"],
      queryFn: () => unwrap(api.GET("/api/progress/plays", { params: { query: { period: "day", key, replays: "analysed" } } })),
    })),
  });
  const rows = found.flatMap((q) => q.data ?? []);
  return (p) => rows.find((r) => r.played_at !== null && Date.parse(r.played_at) === Date.parse(p.played_at!) && r.misses === p.misses)?.result;
}
