import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";

import { api, unwrap, type Schemas } from "../api/client";
import { useJob } from "../api/jobs";
import { useCompletedMaps, useHideMaps, usePlaylist, useSettings } from "../api/queries";
import { CompletedMaps } from "../components/CompletedMaps";
import { ExportPanel } from "../components/ExportPanel";
import { MapTable } from "../components/MapTable";
import { ComeBack } from "../components/PlanPlays";
import { PlaylistLock } from "../components/PlaylistLock";
import { PlanStep, PracticeFrame } from "../components/PracticeFrame";
import { RecommendationControls, type RecommendationOptions } from "../components/RecommendationControls";
import { StageNav } from "../components/StageNav";
import { StaminaText, StreamLengths } from "../components/StreamLengths";
import { cx } from "../lib/cx";
import { int } from "../lib/format";
import { leaves, searchOf, searchWords } from "../lib/planPreview";
import {
  loadPlaylist, playlistKey, practised, savePlaylist, STAGE_SIZE, stageMaps, useRounds, withoutMaps, type PlaylistControls,
} from "../lib/playlist";
import { PRACTISABLE } from "../lib/practise";
import { speedFitNotice } from "../lib/recommendationFit";
import { useWeakestSkill } from "../lib/weakest";
import { Alert, Button, ButtonLink, ErrorCard, IconFlag, JobStatus, Skeleton, Step, Steps } from "../shared";

type MapRow = Schemas["MapRow"];
type Stage = Schemas["PlaylistStage"];

/** The skills whose maps go by another word: "jump maps". */
const KIND: Record<string, string> = { aim: "jump", flow_aim: "spaced stream", sliders: "slider" };

/** What each step of the plan is: its help, and what to do in it (``maps``: the skill's kind of map). */
const STEPS: Record<string, { hint: string; text: (maps: string) => string }> = {
  "Warm-up": { hint: "Easy maps to get your hands moving.", text: () => "10 minutes. 2 or 3 maps about 1 star below your level. Go for full combos." },
  Comfort: { hint: "Maps for this skill that you can play well.", text: (maps) => `20 to 30 minutes of ${maps} maps. Repeat each map until you play it the way you want.` },
  Push: { hint: "A little above what you can do now.", text: () => "10 minutes. One or two maps that are a bit harder." },
};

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

/** Why the pool's maps don't fit a step, the most common reason first. */
function leftOut(st: Stage): string {
  const reasons = Object.entries(st.excluded ?? {}).sort((a, b) => b[1] - a[1]);
  return reasons.length ? ` Left out: ${reasons.map(([reason, count]) => `${/^[A-Z][a-z]/.test(reason) ? reason.charAt(0).toLowerCase() + reason.slice(1) : reason} (${int(count)})`).join(", ")}.` : "";
}

/** Practice for a skill: its plan in steps, kept as it was left. */
export function PlaylistTab({ tabs }: { tabs: ReactNode }) {
  // the playlist as it was left on another tab or page (#107); a "Practise this" link asks for another skill's
  const [params, setParams] = useSearchParams();
  const [saved] = useState(() => practised(loadPlaylist(), params.get("skill"), params.get("focus")));
  // the skill a Practise button asked for (its page's, or a tip's)
  const [asked, setAsked] = useState(() => [params.get("skill")].find((key) => key && PRACTISABLE.has(key)) ?? null);
  useEffect(() => {
    if (!params.has("skill") && !params.has("focus")) return;
    const rest = new URLSearchParams(params);
    rest.delete("skill");
    rest.delete("focus");
    setParams(rest, { replace: true });
  }, [params, setParams]);
  const [options, setOptions] = useState<RecommendationOptions>(saved.options);
  const modified = isModified(options);
  // until a skill is chosen the playlist is for the weakest one, the one suggested above it
  const weakest = useWeakestSkill();
  const q = usePlaylist(options.skill || !weakest.skill ? options : { ...options, skill: weakest.skill }, !modified && (!!options.skill || !weakest.pending));
  const search = useJob("playlist");
  // the search that makes the playlist with mods applied last (not one another window started)
  const [jobId, setJobId] = useState<string | null>(saved.job);
  const searched = search.job?.kind === "playlist" && search.job.id === jobId && search.job.status === "succeeded" ? search.job.result : null;
  // the newest answer for the selection applied
  const fresh = modified ? searched : q.isPlaceholderData ? null : (q.data ?? null);
  // the playlist on screen keeps its maps until Show maps asks for new ones, also when a new play is analysed (#107)
  const [kept, setKept] = useState<Schemas["Playlist"] | null>(saved.playlist);
  const [waiting, setWaiting] = useState(!saved.playlist);
  const [made, setMade] = useState(saved.made);
  // the maps removed from the suggestions since: they leave the playlist, the rest keeps its place
  const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set());
  const [notRemoved, setNotRemoved] = useState<{ stage: string; why: string } | null>(null);
  // the server's playlist after a map was removed: no news, though its maps aren't the ones on screen
  const [known, setKnown] = useState<string | null>(saved.known ?? null);
  if (waiting && fresh) {
    setKept(fresh);
    setWaiting(false);
    setMade(new Date().toISOString());
    setKnown(null);
  }
  const pl = waiting ? (fresh ?? (modified ? null : kept)) : kept;
  const view = useMemo(() => pl && withoutMaps(pl, removed), [pl, removed]);
  const [controls, setControls] = useState<PlaylistControls | null>(saved.controls);
  const controlData = controls ?? controlsOf(q.data ?? pl);
  // the choices made and not searched for yet, and those the controls started from: apart, the maps say what changes
  const [draft, setDraft] = useState<RecommendationOptions | null>(null);
  const [base, setBase] = useState<RecommendationOptions | null>(null);
  const onDraft = useCallback((choice: RecommendationOptions) => {
    setDraft(choice);
    setBase((b) => b ?? choice);
  }, []);
  const [form, setForm] = useState(0);
  const top = useRef<HTMLDivElement>(null);
  const apply = (choice: RecommendationOptions) => {
    // the weak spot stays for the same skill without mods (the controls don't show it); Whole skill drops it
    const keep = !isModified(choice) && choice.skill === options.skill && !("focus" in choice) ? options.focus : choice.focus;
    const next: RecommendationOptions = { ...choice, focus: isModified(choice) ? undefined : keep };
    if (!controls && q.data) setControls(controlsOf(q.data));
    setOptions(next);
    setNotRemoved(null);
    if (next.skill !== asked) setAsked(null);
    setWaiting(true);
    setJobId(null);
    if (isModified(next)) void search.run(() => searchPlaylist(next)).then((job) => setJobId(job?.id ?? null));
  };
  // a tip's Practise button: the whole skill, its skills to check from the start, and the controls show it
  const practise = (skill: string) => {
    const { assessed: _assessed, ...choices } = options;
    apply({ ...choices, skill, focus: undefined });
    setAsked(skill);
    setDraft(null);
    setBase(null);
    setForm((n) => n + 1);
    top.current?.scrollIntoView?.({ behavior: "smooth" });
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
  const newer = !waiting && !modified && !!fresh && ![key, known].includes(playlistKey(fresh));
  const hide = useHideMaps();
  const remove = (stage: string, m: MapRow) =>
    hide.mutate([m.md5], {
      onSuccess: () => {
        setNotRemoved(null);
        setRemoved((all) => new Set([...all, m.md5]));
        if (!modified && !newer) void q.refetch().then((r) => r.data && setKnown(playlistKey(r.data)));
      },
      onError: (e) => setNotRemoved({ stage, why: e.message }),
    });
  // maps finished since it was made keep their place with a check; making it again leaves them out (unless played
  // maps are asked for) and they are listed under Completed maps
  const completed = useCompletedMaps();
  const done = useMemo(() => new Set((completed.data ?? []).map((m) => m.md5)), [completed.data]);
  const checked = useMemo(
    () => [...new Set((view?.stages ?? []).flatMap((st) => st.maps.map((m) => m.md5)).filter((md5) => done.has(md5)))],
    [view, done],
  );
  const finished = checked.length;
  useEffect(() => {
    // while a new playlist loads (no key yet), the groups of the one left stay kept; the checked maps leave it when
    // osu! coach is started again
    savePlaylist({
      options, controls, job: modified ? jobId : null, playlist: waiting ? null : view,
      maps: key ? playlistKey(view) : saved.maps, rounds: key ? by : saved.rounds, done: waiting ? [] : checked,
      ...(made ? { made } : {}), ...(known ? { known } : {}),
    });
  }, [options, controls, modified, jobId, waiting, view, key, by, saved, checked, made, known]);
  const leavesOut = options.exclude_played !== false;
  const shown = useMemo(
    () => new Map((view?.stages ?? []).map((st) => [st.stage, stageMaps(st.maps, rounds(st.stage).at)])),
    [view, rounds],
  );
  // the export takes the maps on screen: five per stage
  const all = useMemo(
    () => [...new Map([...shown.values()].flatMap((s) => s.maps).map((m) => [m.configuration_id ?? m.md5, m])).values()],
    [shown],
  );

  // what Show maps would search for, and what that changes about the maps on screen
  const settings = useSettings().data;
  const latest = q.data ?? pl;
  const from = controlsOf(latest) ?? controlData;
  const now = from && searchOf(options, from, levelAr(latest));
  const next = from && now && draft ? searchOf(draft, from, levelAr(latest)) : now;
  const changed = !!draft && !!base && JSON.stringify(draft) !== JSON.stringify(base);
  const why = (st: Stage) => (m: MapRow) => (changed && next && now ? leaves(m, st.target_stars, next, now) : null);
  const leaving = view ? new Set(view.stages.flatMap((st) => (shown.get(st.stage)?.maps ?? []).filter(why(st)).map((m) => m.configuration_id ?? m.md5))).size : 0;
  const words = next && now ? searchWords(next, now) : [];
  const status = words.length > 0 && (
    <div className="search-words" role="status">
      <p>Maps around {words.map((w, i) => <span key={i}>{i > 0 && ", "}<b className={cx(changed && w.changed && "is-changed")}>{w.text}</b></span>)}.</p>
      {changed && all.length > 0 && (
        <p className="search-words__effect">
          {leaving ? `${leaving} of the ${all.length} maps below will change.`
            : words.some((w) => w.changed) ? `The ${all.length} maps below still fit.` : "Show maps searches again with your changes."}
        </p>
      )}
    </div>
  );

  // the playlist being made: a cover over the page until it is there (#144)
  const making = waiting && (modified ? search.running || (jobId === null && !search.error) : !q.error);
  const lock = <PlaylistLock open={making} focused={!!options.focus} job={modified ? search.job : null} onCancel={search.cancel} />;
  const skill = draft?.skill ?? controlData?.skill;
  const label = (key: string) => latest?.skills?.find((s) => s.key === key)?.label ?? key;
  const formParts = (
    <>
      {controlData ? (
        <RecommendationControls key={form} current={controlData.skill} skills={latest?.skills?.map((s) => s.key)}
          measured={controlData.measured} comfort={controlData.comfort}
          levels={(controlsOf(latest) ?? controlData).levels} levelAr={levelAr(latest)} initial={options} onApply={(choice) => {
            setBase(choice);
            apply(choice);
          }} onDraft={onDraft}
          after={<><ButtonLink to={`/goals?add=${encodeURIComponent(skill ?? "")}`}><IconFlag /> Make this a goal</ButtonLink>{status}</>} />
      ) : q.isPending && !modified && <Skeleton height={76} />}
      {modified && <><JobStatus job={search.job} error={search.error} onCancel={search.cancel} />
        {pl ? <p className="practice__note">Searched {int(pl.coverage_maps ?? 0)} maps with their mods. {int(pl.unavailable_maps ?? 0)} have no file, {int(pl.calculator_unavailable_maps ?? 0)} could
          not be calculated at all and {int(pl.unavailable_configurations ?? 0)} not with some mods. Each step has {int(pl.result_limit ?? 0)} maps at most.</p>
          : !search.error && <Alert tone="info">Every map is worked out with the mods you allow. Your maps are here when the search is done.</Alert>}</>}
      {pl && !pl.has_profile && <Alert tone="info">No replays are analysed yet. {pl.engine === "irt" ? "Analyse some to get maps for your own level." : "Analyse some, or enter your comfort stars and skill ratings, to get maps for your own level."}</Alert>}
      {pl && finished > 0 && leavesOut ? (
        <Alert tone="info">
          You completed {finished} {finished === 1 ? "map" : "maps"} of this playlist (✓). {finished === 1 ? "It leaves" : "They leave"} the
          playlist when osu! coach is started again or Show maps makes a new one. All of them are under completed maps, below the plan.
        </Alert>
      ) : newer && <Alert tone="info">This playlist was made before your latest plays were analysed. Press Show maps to make it again with them.</Alert>}
      {options.focus && pl?.focus && (
        <Alert tone="info">
          <span className="playlist-focus">
            <span>These maps practise <strong>{pl.focus}</strong>, the weak spot your analysis found. They are maps without mods.</span>
            <Button size="sm" onClick={() => apply({ ...options, focus: undefined })}>Whole skill instead</Button>
          </span>
        </Alert>
      )}
      {pl?.has_profile && unrated(pl) && (
        <Alert tone="warn">
          Your <strong>{label(pl.skill)}</strong> has no rating yet, so there is nothing to rank maps against.{" "}
          {pl.engine === "irt" ? "Play more maps with it so it gets measured." : <>Give it one under <strong>Try other skill ratings</strong> above
            (50 is your level), or play more maps with it so it gets measured.</>}
        </Alert>
      )}
    </>
  );

  return (
    <div ref={top}>
      {lock}
      <PracticeFrame
        tabs={tabs}
        asked={asked || options.focus ? { skill: options.skill ?? asked ?? "", focus: (options.focus && pl?.focus) || null } : null}
        form={formParts}
        onPractise={practise}
        send={<ExportPanel maps={all} name={pl?.collection_name ?? ""} preferred={pl?.preferred_client ?? settings?.client ?? "stable"}
          title="Get the maps into osu!" sub="You get the maps only. Set the mods and speed shown in the list yourself before you play." />}
      >
        {view ? (
          <>
            {view.skill === "stamina" && <StreamLengths />}
            {!view.stages.length && <Alert tone="warn">No maps found for this skill at your level.</Alert>}
            <Steps>
              {view.stages.map((st, i) => {
                const { maps, first } = shown.get(st.stage) ?? { maps: [], first: 0 };
                const fitNotice = view.skill === "speed" ? speedFitNotice(maps, st.target_demand) : null;
                const text = STEPS[st.stage]?.text(KIND[view.skill] ?? label(view.skill).toLowerCase()) ?? "";
                return (
                  <Step key={st.stage} n={i + 1}>
                    <PlanStep
                      title={st.stage}
                      hint={STEPS[st.stage]?.hint}
                      text={
                        <>
                          {view.skill === "stamina" && !view.focus && (st.stage === "Warm-up" || st.stage === "Comfort") ? <StaminaText step={st.stage} otherwise={text} /> : text}
                          {st.stage === "Comfort" && (view.skill === "speed" || view.skill === "stamina") && view.stream_bpm && !view.focus ? ` Look for streams at about ${view.stream_bpm.toFixed(0)} BPM.` : ""}
                        </>
                      }
                      actions={
                        st.maps.length > STAGE_SIZE && (
                          <StageNav rounds={rounds(st.stage)} first={first} count={maps.length} total={st.maps.length} onMove={(to) => move(st.stage, to)}
                            about={`${int(st.eligible)} maps fit. Picked around ${st.target_stars?.toFixed(2) ?? "unknown"} stars and a skill demand of ${st.target_demand?.toFixed(1) ?? "unknown"}.`} />
                        )
                      }
                    >
                      {fitNotice && <Alert tone="warn">{fitNotice}</Alert>}
                      {notRemoved?.stage === st.stage && <Alert tone="bad">The map could not be removed and stays in the list. {notRemoved.why}</Alert>}
                      {maps.length > 0 ? (
                        <MapTable key={`${st.stage}:${maps[0].configuration_id ?? maps[0].md5}:${view.skill_adjusted_stars}`} maps={maps} done={done}
                          leaving={why(st)} onHide={hide.isPending ? undefined : (m) => remove(st.stage, m)} />
                      ) : (
                        <p className="practice__note">No map fits this step.{leftOut(st)}</p>
                      )}
                    </PlanStep>
                  </Step>
                );
              })}
              <Step n={view.stages.length + 1}><PlanStep title="Cool down" text="Replay a favourite map, just for fun." /></Step>
              <Step n={view.stages.length + 2} last><ComeBack stages={view.stages} shown={shown} made={made} /></Step>
            </Steps>
            {!!completed.data?.length && <CompletedMaps maps={completed.data} />}
          </>
        ) : q.error && !modified ? (
          <ErrorCard error={q.error} onRetry={() => void q.refetch()} />
        ) : !modified && <Skeleton height={420} />}
      </PracticeFrame>
    </div>
  );
}
