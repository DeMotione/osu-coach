import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";

import { api, unwrap, type Schemas } from "../api/client";
import { useJob } from "../api/jobs";
import { usePlayGoalOptions } from "../api/queries";
import { ExportPanel } from "../components/ExportPanel";
import { FcTargetPicker } from "../components/FcTargetPicker";
import { MapLinks, MapName } from "../components/MapTable";
import { ModPicker } from "../components/ModPicker";
import { ModsIcons } from "../components/ModsIcons";
import { NoPlanYet, PlanStep, PracticeFrame } from "../components/PracticeFrame";
import { StageNav } from "../components/StageNav";
import { clock, fmt, mapName, pct } from "../lib/format";
import { exportGoalMaps, GOAL_MODS, goalModsOfLabel, goalRequest, modsText, validRate } from "../lib/playGoals";
import { STAGE_SIZE, stageMaps, useRounds } from "../lib/playlist";
import {
  Alert, Badge, Button, ButtonLink, type Column, DataTable, EmptyState, ErrorCard, Field, IconChevronRight, IconPlus, IconStar, IconX, Input, JobStatus, Skeleton, Step, Steps, Toggle,
} from "../shared";

type Request = Schemas["PlayGoalRequest"];
type Result = Schemas["PlayGoalResult"];
type Recommendation = Schemas["GoalRecommendation"];
type Goal = Request["goal"];

const PLAYS_TITLE: Record<Goal, string> = { fc: "Maps to practice", farm: "Maps to farm", mod: "Maps to train your mods" };
const LEAD: Record<Goal, string> = {
  fc: "What is stopping your FC? Pick the play you want to turn into a full combo.",
  farm: "Find a score worth going for.",
  mod: "Get comfortable with a mod.",
};
const SUBMIT: Record<Goal, string> = { fc: "Assess my FC goal", farm: "Find maps", mod: "Find training maps" };
/** Until there is a result: what to do, and what comes. */
const NOTHING_YET: Record<Goal, { title: string; text: string }> = {
  fc: { title: "Pick a play, then assess your FC", text: "You get the maps that train what is stopping your full combo, in the same list as for a skill." },
  farm: { title: "Your maps will be here", text: "Choose your mods and click Find maps. The scores worth going for come in the same list as for a skill." },
  mod: { title: "Your maps will be here", text: "Choose your mods and click Find training maps. They come in the same list as for a skill." },
};
/** One line on what to do with the maps found. */
const PLAYS_TEXT: Record<Goal, string> = {
  fc: "They train what is stopping your full combo. Aim for the target accuracy without a combo break.",
  farm: "Best PP first. PP is for a full combo at the target accuracy, not what it adds to your account.",
  mod: "Easier than your normal level, so you can build control with the mod.",
};

/** Why these maps: shown as the "?" next to the results title. */
const PICK_CRITERIA: Record<Goal, string> = {
  fc: "Maps with the target's mods that are at or a little below your level. Ranked by how much they train the skills you are weakest at on the target (or overall, with no attempts). Maps with much faster BPM or higher AR than you play are left out.",
  farm: "Maps with your chosen mods that are within reach of your level, best PP first. PP is for a full combo at the target accuracy.",
  mod: "Maps with the chosen mods that are easier than your normal level, so you can build control with that mod. Maps much faster or with higher AR than you play are left out.",
};

/** One play goal of Practice: its form and its result. A link can carry the replay or the map, the version, the mods. */
export function PlayGoal({ goal, tabs }: { goal: Goal; tabs: ReactNode }) {
  const [params] = useSearchParams();
  const options = usePlayGoalOptions();
  const practise = usePractise();
  if (options.data)
    return (
      <GoalForm key={params.toString()} goal={goal} tabs={tabs} options={options.data} path={params.get("path")} beatmap={params.get("beatmap")} client={params.get("client")} mods={params.get("mods")} />
    );
  return (
    <PracticeFrame tabs={tabs} onPractise={practise} send={<Send goal={goal} />} form={<p className="practice__lead">{LEAD[goal]}</p>}>
      {options.isPending ? <Skeleton height={220} /> : <ErrorCard error={options.error} onRetry={() => void options.refetch()} />}
    </PracticeFrame>
  );
}

/** A tip's Practise button on a play goal's tab: the plan for that skill, on A skill. */
function usePractise() {
  const navigate = useNavigate();
  return useCallback((skill: string) => {
    void navigate(`/practice?skill=${encodeURIComponent(skill)}`);
    window.scrollTo({ top: 0 });
  }, [navigate]);
}

const MAX_PP = 5000; // no play gives more: the server refuses it

/** Whether the form asks for something else than the result was made with (the server fills in the client when none was asked for). */
const changed = (form: Request, used: Request) =>
  (Object.keys(form) as (keyof Request)[]).some((k) =>
    form[k] !== undefined && !(k === "client" && form[k] === null) && JSON.stringify(form[k] ?? null) !== JSON.stringify(used[k] ?? null));

function Send({ goal, shown = [], preferred = "stable" }: { goal: Goal; shown?: Recommendation[]; preferred?: "lazer" | "stable" }) {
  return (
    <ExportPanel maps={exportGoalMaps(shown)} name={`osu-coach: ${goal} ${[...new Set(shown.map((r) => `+${r.map.mods}`))].join(" ")}`}
      preferred={preferred} title={shown.length ? "Get these maps into osu!" : "Get the maps into osu!"}
      sub="You get the maps only. Set the mods and speed shown in the list yourself before you play." />
  );
}

function GoalForm({ goal, tabs, options, path, beatmap, client, mods }: {
  goal: Goal; tabs: ReactNode; options: Schemas["PlayGoalOptions"]; path: string | null; beatmap: string | null; client: string | null; mods: string | null;
}) {
  const [request, setRequest] = useState<Request>(() => {
    const targetMods = mods ? goalModsOfLabel(mods) : undefined;
    return {
      ...goalRequest(goal, options.last_request),
      ...(path ? { replay_path: path, beatmap: null } : {}),
      ...(beatmap && !path ? { beatmap, replay_path: null } : {}),
      ...(client === "lazer" || client === "stable" ? { client } : {}),
      ...(targetMods ? { mods: targetMods.mods, rate: targetMods.rate } : {}),
    };
  });
  const job = useJob("play_goal");
  const practise = usePractise();
  const result = job.job?.kind === "play_goal" && job.job.status === "succeeded" && job.job.result?.request.goal === goal
    ? job.job.result : null;
  const update = (patch: Partial<Request>) => setRequest((previous) => ({ ...previous, ...patch }));
  const { run } = job;

  useEffect(() => {
    if (result && result.evidence_revision !== options.evidence_revision) {
      void run(() => unwrap(api.POST("/api/play-goals", { body: result.request })));
    }
  }, [result, options.evidence_revision, run]);

  const submit = () => void run(() => unwrap(api.POST("/api/play-goals", { body: request })));
  const started = useRef(false);
  useEffect(() => {
    // Arriving from a map or replay link: the target is already chosen, so assess it right away.
    if (started.current || goal !== "fc" || !(path || beatmap)) return;
    started.current = true;
    void run(() => unwrap(api.POST("/api/play-goals", { body: request })));
  }, [goal, path, beatmap, request, run]);
  const ppOk = (request.min_pp ?? 0) <= MAX_PP;
  const invalid = (goal === "farm" && !ppOk) || (goal === "fc" && !request.replay_path && !request.beatmap?.trim())
    || !validRate(request.mods ?? "NM", request.rate) || !validRate(request.training_mod ?? "HD", request.training_rate);
  const { rounds, move } = useRounds(result ? (job.job?.id ?? null) : null);
  const { maps: shown, first } = stageMaps(result?.recommendations ?? [], rounds("plays").at);
  const submitButton = (
    <Button variant="primary" className="goal-form__go" disabled={job.running || invalid || !request.farm_mods?.length} onClick={submit}>{SUBMIT[goal]}</Button>
  );
  const form = (
    <>
      <p className="practice__lead">{LEAD[goal]}</p>
      {goal === "fc" && <FcTargetPicker request={request} update={update} />}
      <div className="goal-form">
        {goal === "fc" && (
          <ModPicker label="Mods you want to FC with" allowNone value={request.mods ?? "NM"}
            onChange={(mods) => update({ mods })} rate={request.rate} onRate={(rate) => update({ rate })} />
        )}
        {goal === "mod" && (
          <ModPicker label="Training mods" value={request.training_mod ?? "HD"}
            onChange={(mods) => update({ training_mod: mods as Request["training_mod"] })}
            rate={request.training_rate} onRate={(training_rate) => update({ training_rate })} />
        )}
        {goal === "farm" && (
          <>
            <FarmMods value={request.farm_mods ?? []} onChange={(farm_mods) => update({ farm_mods })} />
            <div className="goal-form__pp">
              <Field label="Minimum PP">
                <Input type="number" min={0} max={MAX_PP} step={10} placeholder="Any" aria-invalid={!ppOk || undefined} value={request.min_pp ?? ""}
                  onChange={(e) => update({ min_pp: e.target.value === "" ? null : Math.max(0, Number(e.target.value)) })} />
              </Field>
            </div>
          </>
        )}
        {submitButton}
      </div>
      <JobStatus job={job.job} error={job.error} onCancel={() => void job.cancel()} />
      {result && changed(request, result.request) && (
        <Alert tone="info">The maps below use your last choices. Click {SUBMIT[goal]} again to use the new ones.</Alert>
      )}
    </>
  );
  return (
    <PracticeFrame tabs={tabs} onPractise={practise} form={form}
      send={<Send goal={goal} shown={shown} preferred={result?.request.client ?? request.client ?? "stable"} />}>
      {result ? (
        <GoalResults result={result} shown={shown} nav={result.recommendations.length > STAGE_SIZE && (
          <StageNav rounds={rounds("plays")} first={first} count={shown.length} total={result.recommendations.length} onMove={(to) => move("plays", to)} />
        )} />
      ) : (
        <NoPlanYet title={NOTHING_YET[goal].title}>{NOTHING_YET[goal].text}</NoPlanYet>
      )}
    </PracticeFrame>
  );
}

function FarmMods({ value, onChange }: { value: NonNullable<Request["farm_mods"]>; onChange: (value: NonNullable<Request["farm_mods"]>) => void }) {
  const [draft, setDraft] = useState<NonNullable<Request["mods"]>>("HD");
  return (
    <>
      <div className="field" role="group" aria-label="Mod combinations to farm">
        <span className="field__label">Mod combinations to farm</span>
        <div className="modpicker">
          {value.map((m) => (
            <Toggle key={m} className="modpicker__chip farm-mods__chip" pressed title="Remove" aria-label={`${m === "NM" ? "No mods" : `+${m}`}, remove`}
              onClick={() => onChange(value.filter((v) => v !== m))}>{m === "NM" ? "No mods" : <ModsIcons mods={m} />}<IconX /></Toggle>
          ))}
          {!value.length && <span className="practice__note">Add at least one combination.</span>}
        </div>
      </div>
      <ModPicker label="Build a combination" allowNone value={draft} onChange={setDraft} action={
        <Button variant="primary" className="modpicker__action" disabled={value.includes(draft) || value.length >= GOAL_MODS.length}
          onClick={() => onChange([...value, draft])}><IconPlus /> Add</Button>
      } />
    </>
  );
}

const STAGE: Record<Recommendation["stage"], string> = { Starter: "Starter", Core: "Comfort", Stretch: "Push" };

function Mods({ mods, rate }: { mods: Recommendation["map"]["mods"]; rate: number }) {
  return (
    <>
      <span aria-hidden="true"><ModsIcons mods={mods} rate={rate} /></span>
      <span className="visually-hidden">{modsText(mods, rate)}</span>
    </>
  );
}

function playColumns(farm: boolean, estimates: boolean): Column<Recommendation>[] {
  return [
    { key: "map", header: "Map", value: (r) => mapName(r.map), cell: (r) => <MapName map={r.map} /> },
    { key: "mods", header: "Mods", cell: (r) => <Mods mods={r.map.mods} rate={r.map.rate} />, value: (r) => r.map.mods },
    { key: "stars", header: "SR", cell: (r) => fmt(r.map.stars, 2), value: (r) => r.map.stars, align: "center" },
    { key: "bpm", header: "BPM", cell: (r) => fmt(r.map.bpm, 0), value: (r) => r.map.bpm, align: "center" },
    { key: "ar", header: "AR", cell: (r) => fmt(r.map.ar, 1), value: (r) => r.map.ar, align: "center" },
    { key: "length", header: "Length", cell: (r) => clock(r.map.length_s), value: (r) => r.map.length_s, align: "center" },
    { key: "type", header: "Type", cell: (r) => <span className="map-why">{r.map.dynamics ?? ""}</span>, value: (r) => r.map.dynamics, title: "The map's overall character." },
    { key: "step", header: "Step", cell: (r) => <span className="map-why">{STAGE[r.stage]}</span>, value: (r) => STAGE[r.stage],
      title: "Starter: no data yet. Comfort: your level. Push: a bit above it." },
    { key: "target", header: "Target", cell: (r) => pct(r.practice_accuracy, 0), value: (r) => r.practice_accuracy, align: "center",
      title: "Accuracy to aim for, with no combo breaks." },
    ...(estimates ? [{ key: "estimate", header: "Estimate", align: "center" as const,
      cell: (r: Recommendation) => r.accuracy ? `${pct(r.accuracy.low, 0)} to ${pct(r.accuracy.high, 0)}` : "",
      value: (r: Recommendation) => r.accuracy?.median, title: "Accuracy range of your similar plays." }] : []),
    ...(farm ? [{ key: "pp", header: "PP at target", align: "center" as const,
      cell: (r: Recommendation) => r.pp == null ? "" : `${fmt(r.pp, 0)}${r.pp_label?.startsWith("Achievable") ? "" : "*"}`,
      value: (r: Recommendation) => r.pp, title: "PP for a full combo at the target accuracy. * = if you FC it." },
    { key: "pp_ss", header: "PP at SS", align: "center" as const,
      cell: (r: Recommendation) => r.pp_ss == null ? "" : fmt(r.pp_ss, 0),
      value: (r: Recommendation) => r.pp_ss, title: "PP for a 100% play." }] : []),
    { key: "best", header: "Your best", align: "center",
      cell: (r) => r.local_best_accuracy == null ? "" : `${pct(r.local_best_accuracy, 1)}${r.achieved ? " ✓" : ""}`,
      value: (r) => r.local_best_accuracy },
    { key: "link", header: "", align: "right", value: () => null,
      cell: (r) => <MapLinks map={{ url: `https://osu.ppy.sh/beatmaps/${r.map.beatmap_id}`, beatmap_id: r.map.beatmap_id }} /> },
  ];
}

/** The result as steps: for an FC what stops it and what to work on, then the maps (``shown``: those on screen). */
function GoalResults({ result, shown, nav }: { result: Result; shown: Recommendation[]; nav: ReactNode }) {
  const goal = result.request.goal;
  const { target, accuracy } = result;
  const verdict = goal === "fc" && (
    <PlanStep title={<span className={`goal-verdict goal-verdict--${result.tone}`}>{result.verdict}</span>}
      actions={result.replay_path && <ButtonLink variant="white" to={`/check?path=${encodeURIComponent(result.replay_path)}`}>Open detailed map analysis</ButtonLink>}>
      {target && (
        <div className="goal-target">
          <MapName map={target} />
          <Mods mods={target.mods} rate={target.rate} />
          <span>{target.stars.toFixed(2)}<IconStar /></span>
          {target.dynamics && <span>{target.dynamics}</span>}
        </div>
      )}
      <ul className="list list--bullets">{result.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
      {accuracy && (
        <p className="plan-step__text">
          <strong>Estimated accuracy: {pct(accuracy.low, 1)} to {pct(accuracy.high, 1)}</strong>, from {accuracy.plays} similar plays across {accuracy.maps} maps.
        </p>
      )}
    </PlanStep>
  );
  const work = result.blockers.length > 0 && (
    <PlanStep title="What to work on for this map">
      <ul className="goal-blockers">
        {result.blockers.map((b) => (
          <li key={b.skill}>
            <h3>{b.title} <Badge tone={b.observed ? "info" : "muted"}>{b.observed ? "Observed" : "Inferred"}</Badge></h3>
            <p>{b.detail}</p>
            {b.timestamps.length > 0 && <p>Practise around: {b.timestamps.join(", ")}</p>}
          </li>
        ))}
      </ul>
    </PlanStep>
  );
  const maps = (
    <PlanStep title={PLAYS_TITLE[goal]} hint={PICK_CRITERIA[goal]} text={PLAYS_TEXT[goal]} actions={nav}>
      <div className="goal-maps">
        <DataTable label={PLAYS_TITLE[goal]} rows={shown} columns={playColumns(goal === "farm", result.recommendations.some((r) => r.accuracy))} rowKey={(r) => `${r.map.md5}:${r.map.mods}`} colgroup
          empty={<EmptyState title="No maps fit this">Try other mods, or analyse more replays. The list is never filled with maps that do not fit.</EmptyState>} />
      </div>
      {result.warnings.length > 0 && (
        <details className="more">
          <summary><IconChevronRight /> {result.warnings.length} {result.warnings.length === 1 ? "note" : "notes"} on these results</summary>
          <ul className="list list--bullets">{result.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
        </details>
      )}
    </PlanStep>
  );
  const steps = [verdict, work, maps].filter(Boolean);
  return <Steps>{steps.map((step, i) => <Step key={i} n={i + 1} last={i === steps.length - 1}>{step}</Step>)}</Steps>;
}
