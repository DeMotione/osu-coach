import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";

import { api, unwrap, type Schemas } from "../api/client";
import { useJob } from "../api/jobs";
import { useAddPlan, useCompletedMaps, useGoals, usePlaylist, useRemoveGoal } from "../api/queries";
import { Chart } from "../charts/Chart";
import type { ChartTheme } from "../charts/palette";
import { goalsChart } from "../charts/progress";
import { AddGoal } from "../components/AddGoalDialog";
import { CompletedMaps } from "../components/CompletedMaps";
import { ExportPanel } from "../components/ExportPanel";
import { IconTrash } from "../components/icons";
import { MapTable } from "../components/MapTable";
import { PlaylistLock } from "../components/PlaylistLock";
import { RecommendationControls, type RecommendationOptions } from "../components/RecommendationControls";
import { StageNav } from "../components/StageNav";
import { EmptyState, ErrorCard, JobStatus, LoadingPage } from "../components/states";
import { Alert, Badge, Card, Page, Progress, Stat, Tabs, Tiles } from "../components/ui";
import { goalLeft, goalValue } from "../lib/goals";
import { loadPlaylist, playlistKey, practised, savePlaylist, STAGE_SIZE, stageMaps, useRounds, type PlaylistControls } from "../lib/playlist";
import { speedFitNotice } from "../lib/recommendationFit";

type Tab = "goals" | "playlist";

export default function SkillsPage() {
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get("tab") === "playlist" ? "playlist" : "goals";
  return (
    <Page title="Goals & Training">
      <Tabs
        tabs={[
          { value: "goals", label: "Training plan & goals" },
          { value: "playlist", label: "Playlist for a skill" },
        ]}
        value={tab}
        onChange={(t) => setParams(t === "goals" ? {} : { tab: t })}
      />
      {tab === "goals" ? <GoalsTab /> : <PlaylistTab />}
    </Page>
  );
}

// ------------------------------------------------------------------ goals
const STATE: Record<Schemas["GoalOut"]["state"], ["good" | "info" | "warn" | "bad" | "muted", string]> = {
  done: ["good", "reached"],
  "on track": ["good", "on track"],
  behind: ["warn", "behind"],
  overdue: ["bad", "overdue"],
  "no data": ["muted", "no data"],
  paused: ["muted", "paused"],
};

/** Why a paused goal isn't followed: its badge and what to do about it. */
function pausedWhy(goal: Schemas["GoalOut"]): [string, string] {
  switch (goal.paused_reason) {
    case "old_scale":
      return ["paused · previous rating scale", "Set on the previous rating scale, which no longer matches your scores. Add a new goal to follow this skill."];
    case "accuracy":
      return ["paused · previous accuracy scale", "Create a new goal to track the recalibrated score."];
    case "unit":
      return ["paused · set as a score", "Set as a 0–100 score; Star Levels now counts this skill in stars. Add a new goal in stars."];
    default:
      return ["paused", ""];
  }
}

function GoalsTab() {
  const q = useGoals();
  if (q.isPending) return <LoadingPage tiles={3} />;
  if (q.error) return <ErrorCard error={q.error} onRetry={() => void q.refetch()} />;
  const g = q.data;
  return (
    <>
      <Tiles n={3}>
        <Stat label="Open goals" value={g.open.length} />
        <Stat label="Reached" value={g.done.length} />
        <Stat label="Behind or overdue" value={g.behind} />
      </Tiles>
      <Card
        title="Your goals"
        hint="Each goal: a skill score (with Star Levels: a star level) to reach by a date. On track = you are at least as far as the time that has passed. Goals belong to the rating engine they were set with (Settings): the other engine's goals are kept and show again when you switch back."
        foot={g.history.length ? undefined : <AddGoal goals={g} />}
      >
        {g.open.length ? (
          <div className="stack">{g.open.map((x) => <GoalRow key={x.id} goal={x} />)}</div>
        ) : (
          <EmptyState title="No open goals yet">Add one below or make a plan from your weakest skills.</EmptyState>
        )}
      </Card>
      {g.history.length > 0 && <HistoryCard history={g.history} foot={<AddGoal goals={g} />} />}
      <PlanCard goals={g} />
      {g.done.length > 0 && (
        <Card title="Reached goals">
          <ul className="list list--bullets">
            {g.done.map((x) => (
              <li key={x.id}>
                <strong>{x.label}</strong> {goalValue(x.start, x.unit)} → {goalValue(x.target, x.unit)}, reached {x.done} (set {x.created})
                {x.score_source === "legacy" && " · previous rating scale"}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function GoalRow({ goal }: { goal: Schemas["GoalOut"] }) {
  const remove = useRemoveGoal();
  const [tone, stateWord] = STATE[goal.state];
  // set before 0.10: those scores can't be compared with today's, so the goal isn't followed any more (#70)
  const oldScale = goal.score_source === "legacy";
  const paused = goal.state === "paused";
  const [pausedWord, pausedText] = pausedWhy(goal);
  const word = paused ? pausedWord : stateWord;
  return (
    <div className="goal">
      <div className="stack" style={{ gap: 4 }}>
        <span className="goal__title">
          {goal.label}: {goalValue(goal.start, goal.unit)} → {goalValue(goal.target, goal.unit)} by {goal.deadline}
          {!paused && ` · now ${goalValue(goal.current, goal.unit)}`} {" "}
          <Badge tone={tone}>{word}</Badge>
        </span>
        <span className="goal__meta">
          <span>{goal.state === "paused" ? `Original deadline ${goal.deadline}` : goal.days_left >= 0 ? `${goal.days_left} days left` : `${-goal.days_left} days overdue`}</span>
          {goal.left !== null && goal.left > 0 && <span>{goalLeft(goal.left, goal.unit)} to go</span>}
          {paused && pausedText && <span>{pausedText}</span>}
          {oldScale && goal.state !== "paused" && <span>Previous rating scale</span>}
        </span>
      </div>
      <button type="button" className="btn btn--ghost btn--sm btn--danger" onClick={() => remove.mutate(goal.id)} disabled={remove.isPending}>
        <IconTrash /> Remove
      </button>
      {goal.progress !== null && <Progress value={goal.progress} text={`${Math.round(goal.progress * 100)}% of the way`} />}
    </div>
  );
}

function HistoryCard({ history, foot }: { history: Schemas["GoalHistory"][]; foot: ReactNode }) {
  const build = useCallback((t: ChartTheme) => goalsChart(history, t), [history]);
  return (
    <Card
      title="Goal skills day by day"
      hint="Goals on the current rating scale. Lines: your score over the plays of the last 7 days, on each day you played (a skill in stars, with Star Levels: where you are today). ◆ each goal: its target, at its deadline. Hover a skill to bring it forward; click its name below the chart to hide it."
      foot={foot}
    >
      <Chart build={build} height={320} label="Goal skills day by day" />
    </Card>
  );
}

function PlanCard({ goals }: { goals: Schemas["GoalsOut"] }) {
  const plan = useAddPlan();
  return (
    <Card
      title="A 4-week plan"
      hint="Up to 3 measured skills below your comfort level, each with a target 10 points higher (with Star Levels: half a star higher)."
    >
      {goals.suggested.length ? (
        <ul className="list">
          {goals.suggested.map((s) => (
            <li key={s.skill} className="mini">
              <span className="mini__title">
                {s.label}: {goalValue(s.current, s.unit)} → {goalValue(s.target, s.unit)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title={goals.skills.length ? "No measured weak skills without a goal" : "No measured skill ratings yet"} />
      )}
      {goals.weak_without_goal.length > 0 && (
        <p className="small muted">
          Still below your level and without a goal: {goals.weak_without_goal.map((s) => `${s.label} (${goalValue(s.value, s.unit)})`).join(", ")}.
        </p>
      )}
      {plan.isError && <Alert tone="bad">{plan.error.message}</Alert>}
      <div className="grow" />
      <button type="button" className="btn" disabled={!goals.suggested.length || plan.isPending} onClick={() => plan.mutate()}>
        Make this plan
      </button>
    </Card>
  );
}

// ------------------------------------------------------------------ playlist
const isModified = (o: RecommendationOptions) => !!(o.allow_hr || o.allow_hd || o.adjustable_dt);
const controlsOf = (p: Schemas["Playlist"] | null | undefined): PlaylistControls | null =>
  p ? { skill: p.skill, measured: p.measured_abilities ?? {}, comfort: p.comfort, levels: p.engine === "irt" ? (p.skill_levels ?? {}) : undefined } : null;
const searchPlaylist = (next: RecommendationOptions) => unwrap(api.POST("/api/playlists/search", { body: {
  skill: next.skill, assessed: next.assessed, ratings: next.ratings, comfort: next.comfort,
  kappa: next.kappa ?? 0.5, min_relevance: next.min_relevance ?? 0.3, exclude_played: next.exclude_played ?? true,
  allow_hr: !!next.allow_hr, allow_hd: !!next.allow_hd, adjustable_dt: !!next.adjustable_dt,
  min_rate: next.min_rate ?? 1.10, max_rate: next.max_rate ?? 2.00, ar: next.ar,
} }));

/** The AR range around the level the playlist was made with (the controls' "Around your level"). */
const levelAr = (p: Schemas["Playlist"] | null | undefined): [number, number] | null =>
  p?.level_ar?.length === 2 ? [p.level_ar[0], p.level_ar[1]] : null;

/** The playlist's skill has no rating (measured or typed in): no map can be ranked for it. */
const unrated = (pl: Schemas["Playlist"]) =>
  pl.stages.length > 0 && pl.stages.every((st) => !st.maps.length && (st.excluded ?? {})["Target player rating unknown"]);

function PlaylistTab() {
  // the playlist as it was left on another tab or page (#107); a "Practise this" link asks for another skill's
  const [params, setParams] = useSearchParams();
  const [saved] = useState(() => practised(loadPlaylist(), params.get("skill"), params.get("focus")));
  useEffect(() => {
    if (params.has("skill") || params.has("focus")) setParams({ tab: "playlist" }, { replace: true });
  }, [params, setParams]);
  const [options, setOptions] = useState<RecommendationOptions>(saved.options);
  const modified = isModified(options);
  const q = usePlaylist(options, !modified);
  const search = useJob("playlist");
  // the search that makes the playlist with mods applied last (not one another window started)
  const [jobId, setJobId] = useState<string | null>(saved.job);
  const searched = search.job?.kind === "playlist" && search.job.id === jobId && search.job.status === "succeeded" ? search.job.result : null;
  // the newest answer for the selection applied
  const fresh = modified ? searched : q.isPlaceholderData ? null : (q.data ?? null);
  // the playlist on screen keeps its maps until Show maps asks for new ones, also when a new play is analysed (#107)
  const [kept, setKept] = useState<Schemas["Playlist"] | null>(saved.playlist);
  const [waiting, setWaiting] = useState(!saved.playlist);
  if (waiting && fresh) {
    setKept(fresh);
    setWaiting(false);
  }
  const pl = waiting ? (fresh ?? (modified ? null : kept)) : kept;
  const [controls, setControls] = useState<PlaylistControls | null>(saved.controls);
  const controlData = controls ?? controlsOf(q.data ?? pl);
  const apply = (choice: RecommendationOptions) => {
    // the weak spot stays for the same skill without mods (the controls don't show it); Whole skill drops it
    const keep = !isModified(choice) && choice.skill === options.skill && !("focus" in choice) ? options.focus : choice.focus;
    const next: RecommendationOptions = { ...choice, focus: isModified(choice) ? undefined : keep };
    if (!controls && q.data) setControls(controlsOf(q.data));
    setOptions(next);
    setWaiting(true);
    setJobId(null);
    if (isModified(next)) void search.run(() => searchPlaylist(next)).then((job) => setJobId(job?.id ?? null));
  };
  // a playlist with mods still being made when this window lost its search (a reload, or another window's search in
  // its place): follow that search again, and run it again if the server no longer has it
  const { run } = search;
  const lost = useRef(modified && waiting && search.job?.id !== jobId);
  useEffect(() => {
    if (!lost.current) return;
    lost.current = false;
    const again = () => searchPlaylist(options);
    const request = saved.job ? unwrap(api.GET("/api/jobs/{job_id}", { params: { path: { job_id: saved.job } } })).catch(again) : again();
    void run(() => request).then((job) => setJobId(job?.id ?? null));
  }, [run, options, saved.job]);
  // which group of five each stage shows; a new playlist starts again with the best ones
  const key = playlistKey(pl);
  const { rounds, move, by } = useRounds(key, { of: saved.maps, by: saved.rounds });
  // plays analysed since it was made would change it: say so, Show maps makes it again
  const newer = !waiting && !modified && !!fresh && playlistKey(fresh) !== key;
  // maps finished since it was made keep their place with a check; making it again leaves them out (unless played
  // maps are asked for) and they are listed under Completed maps
  const completed = useCompletedMaps();
  const done = useMemo(() => new Set((completed.data ?? []).map((m) => m.md5)), [completed.data]);
  const checked = useMemo(
    () => [...new Set((pl?.stages ?? []).flatMap((st) => st.maps.map((m) => m.md5)).filter((md5) => done.has(md5)))],
    [pl, done],
  );
  const finished = checked.length;
  useEffect(() => {
    // while a new playlist loads (no key yet), the groups of the one left stay kept; the checked maps leave it when
    // osu! coach is started again
    savePlaylist({
      options, controls, job: modified ? jobId : null, playlist: waiting ? null : kept, maps: key ?? saved.maps, rounds: key ? by : saved.rounds,
      done: waiting ? [] : checked,
    });
  }, [options, controls, modified, jobId, waiting, kept, key, by, saved, checked]);
  const leavesOut = options.exclude_played !== false;
  const shown = useMemo(
    () => new Map((pl?.stages ?? []).map((st) => [st.stage, stageMaps(st.maps, rounds(st.stage).at)])),
    [pl, rounds],
  );
  // the export takes the maps on screen: five per stage
  const all = useMemo(
    () => [...new Map([...shown.values()].flatMap((s) => s.maps).map((m) => [m.configuration_id ?? m.md5, m])).values()],
    [shown],
  );

  // the playlist being made: a cover over the page until it is there (#144)
  const making = waiting && (modified ? search.running || (jobId === null && !search.error) : !q.error);
  const lock = <PlaylistLock open={making} focused={!!options.focus} job={modified ? search.job : null} onCancel={search.cancel} />;
  if (!pl && q.isPending && !modified) return <>{lock}<LoadingPage tiles={2} /></>;
  if (q.error && !pl) return <ErrorCard error={q.error} onRetry={() => void q.refetch()} />;
  return (
    <>
      {lock}
      {controlData && <RecommendationControls current={controlData.skill} skills={(q.data ?? pl)?.skills?.map((s) => s.key)}
        measured={controlData.measured} comfort={controlData.comfort}
        levels={(controlsOf(q.data ?? pl) ?? controlData).levels} levelAr={levelAr(q.data ?? pl)} initial={options} onApply={apply} />}
      {modified && <><JobStatus job={search.job} error={search.error} onCancel={search.cancel} />
        {pl ? <p className="small muted">Searched {pl.coverage_maps ?? 0} maps with verified data; {pl.unavailable_maps ?? 0} missing files; {pl.calculator_unavailable_maps ?? 0} without any supported calculation; {pl.unavailable_configurations ?? 0} individual configurations could not be calculated. Showing up to {pl.result_limit ?? 0} distinct maps per stage.</p>
          : <Alert tone="info">Searching exact map configurations. Available maps and exclusions will be shown when the search finishes.</Alert>}</>}
      {pl && <>
      {finished > 0 && leavesOut ? (
        <Alert tone="info">
          You completed {finished} {finished === 1 ? "map" : "maps"} of this playlist (✓). {finished === 1 ? "It leaves" : "They leave"} the
          playlist when osu! coach is started again or Show maps makes a new one; completed maps are listed under Completed maps.
        </Alert>
      ) : newer && <Alert tone="info">This playlist was made before your latest plays were analysed. Press Show maps to make it again with them.</Alert>}
      {options.focus && pl.focus && (
        <Alert tone="info">
          <span className="playlist-focus">
            <span>
              This playlist practises <strong>{pl.focus}</strong>: the weak spot your analysis found. Every map is about it; maps without
              mods.
            </span>
            <button type="button" className="btn btn--sm" onClick={() => apply({ ...options, focus: undefined })}>
              Whole skill instead
            </button>
          </span>
        </Alert>
      )}
      <Card>
        {!pl.has_profile && <Alert tone="info">No replays analysed yet — enter comfort stars and player ratings to get a personal playlist.</Alert>}
        <p className="muted">
          {(pl.skill === "speed" || pl.skill === "stamina") && pl.stream_bpm && !pl.focus ? (
            <>
              Stream target ≈ <strong>{pl.stream_bpm.toFixed(0)} BPM</strong> ·{" "}
            </>
          ) : null}
          {pl.ar_range?.length === 2 ? (
            <>
              AR {pl.ar_range[0].toFixed(1)}–{pl.ar_range[1].toFixed(1)}
              {options.ar === undefined ? " (around your level)" : ""} ·{" "}
            </>
          ) : null}
          Collection name: <code>{pl.collection_name}</code>
        </p>
        {pl.skill_adjusted_stars !== null && pl.skill_adjusted_stars !== undefined ? (
          <p className="small muted">Skill-adjusted target: {pl.skill_adjusted_stars.toFixed(2)}★.</p>
        ) : pl.has_profile && unrated(pl) ? (
          <Alert tone="warn">
            Your <strong>{pl.skills.find((s) => s.key === pl.skill)?.label ?? pl.skill}</strong> has no rating yet, so there is nothing to rank
            maps against. Give it one under <strong>Try other skill ratings</strong> above (50 = your level), or play more maps with it so it
            gets measured.
          </Alert>
        ) : null}
      </Card>
      {pl.stages.length ? (
        pl.stages.map((st) => {
          const { maps, first } = shown.get(st.stage) ?? { maps: [], first: 0 };
          const fitNotice = pl.skill === "speed" ? speedFitNotice(maps, st.target_demand) : null;
          return (
            <Card
              key={st.stage}
              title={st.stage}
              hint={`${st.eligible} eligible · target ${st.target_stars?.toFixed(2) ?? "unknown"}★ · target demand ${st.target_demand?.toFixed(1) ?? "unknown"}`}
              actions={
                st.maps.length > STAGE_SIZE && (
                  <StageNav rounds={rounds(st.stage)} first={first} count={maps.length} total={st.maps.length} onMove={(to) => move(st.stage, to)} />
                )
              }
            >
              {fitNotice && <Alert tone="warn">{fitNotice}</Alert>}
              <MapTable key={`${st.stage}:${st.eligible}:${maps[0]?.configuration_id ?? maps[0]?.md5 ?? ""}:${pl.skill_adjusted_stars}`} maps={maps} done={done} />
              {!st.eligible && <p className="small muted">{Object.entries(st.excluded ?? {}).map(([reason, count]) => `${reason}: ${count}`).join(" · ")}</p>}
            </Card>
          );
        })
      ) : (
        <Alert tone="warn">No maps found for this skill at your level.</Alert>
      )}
      {!!completed.data?.length && <CompletedMaps maps={completed.data} />}
      {all.length > 0 && (
        <ExportPanel
          maps={all}
          name={pl.collection_name}
          preferred={pl.preferred_client}
          title="Get the playlist into osu!"
          sub="lazer: one folder to import maps and collection; stable: add the collection and download the maps."
        />
      )}
      </>}
    </>
  );
}
