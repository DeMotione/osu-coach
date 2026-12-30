import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";

import type { Schemas } from "../api/client";
import { useAim, useAimHeat, useAimOverUnder, useAnalysedReplays, useClicks, useSetup } from "../api/queries";
import { Chart } from "../charts/Chart";
import { judgedBars } from "../charts/judged";
import type { ChartTheme } from "../charts/palette";
import { ClicksView } from "../components/Clicks";
import { DirectionWheel } from "../components/DirectionWheel";
import { Fact, Facts, TabletFacts } from "../components/Facts";
import { JumpHeat, JumpHeatLegend } from "../components/JumpHeat";
import { TabletHeat } from "../components/TabletHeat";
import {
  ANGLE_SHORT, averageAlong, clicksSay, distanceWord, jumpAngle, jumpDistance, jumpName, type JumpKind, overshoot, screenPart, timesAs, weakJumps,
} from "../lib/aimWords";
import { clickFilter, clicksCaption, starBounds } from "../lib/clicks";
import { dayOf, utcRange, type DayRange } from "../lib/dateRange";
import { fmt, int, pct, signed } from "../lib/format";
import { CLEAR_HEAT, lean } from "../lib/jumpMap";
import { aimSpot } from "../lib/practise";
import { handView, setupNote, tabletView, type TabletView } from "../lib/tablet";
import { judge, type Judged, listed, MIN_NOTES, share, weakest } from "../lib/verdict";
import {
  BigAnswer, Button, ChartPanel, DateRangePicker, EmptyState, IconStar, IconWarn, Legend, type LegendItem, Page, PractiseLink, QueryView, RangeSlider,
  SectionHead, Segmented, SideNumber, Skeleton, Verdict,
} from "../shared";

/** Which jumps do I miss? */
export default function AimPage() {
  const q = useAim();
  return (
    <Page title="Aim">
      <QueryView query={q}>{(aim) => <AimBody aim={aim} />}</QueryView>
    </Page>
  );
}

type Groups = Record<JumpKind, Judged[]>;

function AimBody({ aim }: { aim: Schemas["AimPage"] }) {
  const groups: Groups = useMemo(
    () => ({
      distance: judge(aim.distances.map((d) => ({ label: d.bin, rate: d.miss_rate, n: d.objects }))),
      direction: judge(aim.directions.map((d) => ({ label: d.direction, rate: d.miss_rate, n: d.objects }))),
      angle: judge(aim.angles.map((a) => ({ label: a.bin, rate: a.miss_rate, n: a.objects }))),
    }),
    [aim],
  );
  const quadrants = useMemo(() => judge(aim.quadrants.map((q) => ({ label: q.quadrant, rate: q.miss_rate, n: q.objects }))), [aim]);
  const along = averageAlong(aim.distances, MIN_NOTES);
  return (
    <div className="aim">
      <Answer groups={groups} kpis={aim.kpis} along={along} />
      <div className="aim__jumps">
        <DistanceCard groups={groups.distance} along={along} />
        <DirectionsCard groups={groups.direction} />
        <AnglesCard groups={groups.angle} />
      </div>
      <TabletHeatCard quadrants={quadrants} />
      <ClicksCard />
    </div>
  );
}

const enough = (groups: Judged[]) => groups.some((g) => g.standing !== "few");

/** The kind of jump that costs the most misses, whichever way the jumps are told apart, and the numbers behind it. */
function Answer({ groups, kpis: k, along }: { groups: Groups; kpis: Schemas["AimPage"]["kpis"]; along: number | null }) {
  const kinds = Object.keys(groups) as JumpKind[];
  const cost = (g: Judged) => ((g.rate ?? 0) - (g.usual ?? 0)) * g.n;
  const worst = kinds
    .flatMap((kind) => weakest(groups[kind]).slice(0, 1).map((g) => ({ ...g, name: jumpName(kind, g.label) })))
    .sort((a, b) => cost(b) - cost(a))[0];
  // the kind that costs the most misses needn't be the one missed most often
  const highest = kinds.flatMap((kind) => weakest(groups[kind])).every((g) => (g.ratio ?? 0) <= (worst?.ratio ?? 0));
  return (
    <section className="card aim__wide">
      <SectionHead title="Your aim" hint="From all your analysed replays." />
      <BigAnswer
        tone={worst && "bad"}
        value={worst ? share(worst.rate) : pct(k.jump_miss_rate)}
        words={worst ? `of ${worst.name} missed` : "of jumps missed"}
        note={
          worst ? `${highest ? "Your weakest jumps" : "They cost you the most misses"}, ${timesAs(worst.ratio)} your average of ${share(worst.usual)}.`
          : kinds.some((kind) => enough(groups[kind])) ? "No kind of jump stands out."
          : "Not enough jumps yet to tell which kind you miss most."
        }
      >
        {worst && <SideNumber value={pct(k.jump_miss_rate)} label="Jump miss rate" note="Of all jumps" />}
        <SideNumber value={pct(k.near_miss_share, 0)} label="Near misses" hint="Misses that landed just outside the circle." note="Of your aim misses" />
        <SideNumber
          value={signed(k.jump_along_pct, 1, "%")}
          label="Distance error"
          hint="How far your clicks land from the note along the jump. Minus is a bit short, plus is past it."
          note={k.jump_along_pct === null ? "Not enough jumps yet" : (distanceWord(along, k.jump_along_pct) ?? "Of the jump's length")}
        />
      </BigAnswer>
    </section>
  );
}

/** One way to tell jumps apart: its chart and the sentence that says the answer. */
function JumpCard({ kind, title, hint, groups, none, few, more, children }: {
  kind: JumpKind;
  title: string;
  hint: string;
  groups: Judged[];
  /** the sentence when nothing stands out: its first words, and the rest */
  none: [string, string];
  few: string;
  /** what else there is to say */
  more?: string | null;
  children: ReactNode;
}) {
  const bad = weakest(groups);
  const weak = bad.length > 0 ? weakJumps(kind, bad) : null;
  const practise = bad.length > 0 ? aimSpot(kind, bad[0].label) : null;
  const unsure = groups.some((g) => g.standing === "few" && g.rate !== null);
  return (
    <section className="card aim-jump">
      <SectionHead title={title} hint={hint} actions={practise && <PractiseLink practise={practise} />} />
      <ChartPanel className="aim-jump__chart" legend={<Legend items={standings(groups)} />}>{children}</ChartPanel>
      <Verdict tone={weak ? "bad" : enough(groups) ? "good" : "muted"}>
        {weak ? <><strong>{weak.what}</strong>: {weak.more}</> : enough(groups) ? <><strong>{none[0]}</strong> {none[1]}</> : few}
        {more && enough(groups) && ` ${more}`}
        {unsure && enough(groups) && " A number with a ? has too few jumps to tell."}
      </Verdict>
    </section>
  );
}

const averageOf = (groups: Judged[]) => groups.find((g) => g.usual !== null)?.usual ?? null;

function standings(groups: Judged[]): LegendItem[] {
  const average = averageOf(groups);
  return [
    { label: `Your average${average === null ? "" : `, ${share(average)}`}`, color: "text", line: "dashed" },
    { label: "Clearly worse", color: "bad" },
    { label: "Clearly better", color: "good" },
  ];
}

/** A chart's numbers in words, for a screen reader: "Missed by jump distance. <0.5 1.1%, … Average 2.2%". */
const inWords = (what: string, groups: Judged[]) =>
  `Missed by ${what}. ${groups.filter((g) => g.rate !== null).map((g) => `${g.label} ${share(g.rate)}`).join(", ")}. Average ${share(averageOf(groups))}`;

function DistanceCard({ groups, along }: { groups: Judged[]; along: number | null }) {
  const build = useCallback((t: ChartTheme) => judgedBars({ groups, unit: "jumps", axisName: "Distance", describe: jumpDistance }, t), [groups]);
  return (
    <JumpCard
      kind="distance"
      title="By jump distance"
      hint="How often you miss a jump, by how far the note is from the one before. The distance is counted in circle widths."
      groups={groups}
      none={["No jump length stands out.", "You miss about the same however far you jump."]}
      few="Not enough jumps yet to compare the distances."
      more={overshoot(along)}
    >
      <Chart build={build} height={0} label={inWords("jump distance", groups)} />
    </JumpCard>
  );
}

function DirectionsCard({ groups }: { groups: Judged[] }) {
  return (
    <JumpCard
      kind="direction"
      title="By jump direction"
      hint="How often you miss, by the direction you move in. Longer means more misses. The dashed ring is your average."
      groups={groups}
      none={["No direction stands out.", "You miss about the same whichever way you move."]}
      few="Not enough jumps yet to compare the directions."
    >
      <DirectionWheel groups={groups} label={inWords("jump direction", groups)} />
    </JumpCard>
  );
}

function AnglesCard({ groups }: { groups: Judged[] }) {
  const short = useMemo(() => groups.map((g) => ({ ...g, label: ANGLE_SHORT[g.label] ?? g.label })), [groups]);
  const build = useCallback(
    (t: ChartTheme) =>
      judgedBars({ groups: short, unit: "jumps", axisName: "Turn", describe: (l) => jumpAngle(Object.keys(ANGLE_SHORT).find((k) => ANGLE_SHORT[k] === l) ?? l) }, t),
    [short],
  );
  return (
    <JumpCard
      kind="angle"
      title="By angle between jumps"
      hint="How often you miss, by how sharp the turn is from one jump to the next."
      groups={groups}
      none={["No kind of turn stands out.", "Sharp and wide jumps cost you about the same."]}
      few="Not enough jumps yet to compare the angles."
    >
      <Chart build={build} height={0} label={inWords("angle between jumps", short)} />
    </JumpCard>
  );
}

/** The days with plays, and how many plays there are. */
function usePlays() {
  const replays = useAnalysedReplays();
  const plays = useMemo(() => replays.data ?? [], [replays.data]);
  const played = useMemo(() => new Set(plays.flatMap((r) => (r.played_at ? [dayOf(r.played_at)] : []))), [plays]);
  return { plays, played };
}

function Played({ value, onChange, played, label }: { value: DayRange | null; onChange: (d: DayRange | null) => void; played: Set<string>; label: string }) {
  return (
    <div className="labelled">
      <div className="labelled__head">
        <span className="field__label">Played</span>
      </div>
      <DateRangePicker value={value} onChange={onChange} played={played} label={label} />
    </div>
  );
}

/** "474 of 499": the plays a drawing counts. */
function PlaysFact({ counted, all }: { counted: number; all: number }) {
  if (!all) return null;
  return <Fact label="Plays" value={<>{int(counted)} of {int(all)}<span className="visually-hidden"> plays</span></>} />;
}

/** What stands in a drawing's place while it loads, or when it can't be loaded. */
function NoDrawing({ error, retry }: { error: unknown; retry?: () => unknown }) {
  if (!error) return <Skeleton className="aim__loading" />;
  return (
    <ChartPanel className="drawing">
      <EmptyState icon={<IconWarn />} tone="warn" title="This couldn't be loaded" action={retry && <Button onClick={() => void retry()}>Try again</Button>}>
        {error instanceof Error ? error.message : String(error)}
      </EmptyState>
    </ChartPanel>
  );
}

type HeatKind = Schemas["AimHeat"]["kind"];
type Shown = HeatKind | "over_under";
type Zoom = "close" | "whole";

/** What the map left out: "Left out: 1,204 notes of streams after their first, …". */
function leftOut(d: Schemas["AimHeat"]): string {
  const o = d.left_out;
  const parts = [
    o.stream_notes > 0 && `${int(o.stream_notes)} notes of streams after their first`,
    o.tapping_misses > 0 && `${int(o.tapping_misses)} misses of the tapping`,
    o.hard_plays > 0 &&
      `${int(o.hard_plays)} ${o.hard_plays === 1 ? "play" : "plays"} more than ${d.above_level}★ above your level${d.level ? ` (${fmt(d.level, 2)}★)` : ""}`,
  ].filter((p) => p !== false);
  return parts.length ? ` Left out: ${listed(parts)}.` : "";
}

/** What the drawing assumes for want of a setting, and where to set it. */
function SetupNote({ view, setup }: { view: TabletView; setup: Schemas["SetupModel"] }) {
  const gear = <Link to="/gear" aria-label="Open Gear">Gear</Link>;
  if (setup.device !== "tablet") return <p className="aim__small">With a mouse, the playfield is drawn on your screen.</p>;
  if (!view.area) return <p className="aim__small">Set your tablet area in {gear} to see this on your tablet.</p>;
  if (!view.tablet) return <p className="aim__small">Pick your tablet in {gear} to see the area on it. Centre and covers are not set there yet.</p>;
  if (view.assumed) return <p className="aim__small">The area's position isn't set in {gear} yet, so it is drawn in the middle of the tablet.</p>;
  return null;
}

/** Where on the tablet (or the screen) you miss: notes or slider ends, or the jumps you overaim and underaim, on the
 * days chosen (#199). A mouse has no place on the screen, only its movement: a mouse player sees the over- and underaim
 * first. ``quadrants``: a part of the screen that is a weak spot can be practised here. */
function TabletHeatCard({ quadrants }: { quadrants: Judged[] }) {
  const [chosen, setChosen] = useState<Shown | null>(null);
  const [zoom, setZoom] = useState<Zoom>("close"); // a small area on a large tablet leaves nothing to see (#214)
  const [dates, setDates] = useState<DayRange | null>(null);
  const { plays, played } = usePlays();
  const setup = useSetup();
  const mouse = setup.data?.device === "mouse";
  const shown = chosen ?? (mouse ? "over_under" : "misses");
  const jumps = shown === "over_under";
  const view = useMemo(() => (setup.data ? tabletView(setup.data) : null), [setup.data]);
  const onScreen = !!view && !view.area;
  const surface = onScreen ? "screen" : "tablet";
  const corner = weakest(quadrants)[0];
  const practise = !jumps && corner && aimSpot("quadrant", corner.label);
  const ways = { value: "over_under" as const, label: "Over / underaim" };
  const places = [
    { value: "misses" as const, label: "Misses" },
    { value: "slider_ends" as const, label: "Slider ends" },
  ];
  return (
    <section className="card tablet-heat-card aim__half">
      <SectionHead
        title={jumps ? "Where you overaim and underaim" : onScreen ? "Where you miss on the screen" : "Where you miss on your tablet"}
        hint={
          jumps
            ? "The jumps you miss past the note and short of it, a map each. The dot in the middle is where your cursor starts; each cell is a jump that far in that direction."
            : `Every small cell is a part of the playfield. "Whole ${surface}" shows where it lies on your ${surface}.`
        }
        actions={
          <>
            {practise && <PractiseLink practise={practise} />}
            <Segmented<Shown> size="sm" label="Show" value={shown} onChange={setChosen} options={mouse ? [ways, ...places] : [...places, ways]} />
          </>
        }
      />
      <div className="aim__controls">
        <Played value={dates} onChange={setDates} played={played} label="Heat map dates" />
        {!jumps && (
          <div className="labelled">
            <div className="labelled__head">
              <span className="field__label">Zoom</span>
            </div>
            <Segmented<Zoom> label="Zoom" value={zoom} onChange={setZoom}
              options={[{ value: "close", label: "Playfield" }, { value: "whole", label: `Whole ${surface}` }]} />
          </div>
        )}
      </div>
      {jumps ? (
        <OverUnder setup={setup.data} error={setup.error} retry={setup.refetch} dates={dates} plays={plays.length} />
      ) : (
        <Places kind={shown} close={zoom === "close"} view={view} setup={setup.data} setupError={setup.error} retry={setup.refetch} dates={dates} plays={plays.length} corner={corner} />
      )}
    </section>
  );
}

/** The notes or slider ends missed, where they are on the tablet (or the screen). */
function Places({ kind, close, view, setup, setupError, retry, dates, plays, corner }: {
  kind: HeatKind;
  close: boolean;
  view: TabletView | null;
  setup?: Schemas["SetupModel"];
  setupError: unknown;
  retry: () => unknown;
  dates: DayRange | null;
  plays: number;
  corner?: Judged;
}) {
  const filter = useMemo(() => (dates ? utcRange(dates) : {}), [dates]);
  const q = useAimHeat(kind, filter);
  const misses = kind === "misses";
  const what = misses ? "notes" : "slider ends";
  const d = q.data;
  return (
    <>
      <Facts>
        {view && setup && <TabletFacts view={view} setup={setup} />}
        {d && <PlaysFact counted={d.plays} all={plays} />}
      </Facts>
      {view && setup && d ? (
        <>
          <TabletHeat view={view} data={d} what={what} close={close} />
          <div className="aim__text">
            {d.notes === 0 ? (
              <Verdict tone="muted">{dates ? `No ${what} in the plays of these days.` : `No ${what} yet.`}</Verdict>
            ) : d.heat.some((h) => h >= CLEAR_HEAT) ? (
              <Verdict tone="bad">
                <strong>The pink spots are where you miss {misses ? "your aim" : what} clearly more often than your usual {pct(d.average)}.</strong> The pinker, the more.
              </Verdict>
            ) : (
              <Verdict tone="good">
                <strong>No spot stands out.</strong> You miss {misses ? "" : `${what} `}about as often all over the playfield, {pct(d.average)}.
              </Verdict>
            )}
            {corner && (
              <p>
                You miss more of the {screenPart(corner.label)}: {share(corner.rate)}, {timesAs(corner.ratio)} your average.
              </p>
            )}
            {(d.notes > 0 || leftOut(d)) && (
              <p className="aim__small">
                {d.notes > 0 && `${int(d.misses)} ${misses ? "aim misses" : "missed"} of ${int(d.notes)} ${what} counted.`}
                {leftOut(d)}
              </p>
            )}
            <SetupNote view={view} setup={setup} />
          </div>
        </>
      ) : (
        <NoDrawing error={q.error ?? setupError} retry={q.error ? q.refetch : retry} />
      )}
    </>
  );
}

const LEAN = {
  over: "You overaim more than you underaim",
  under: "You underaim more than you overaim",
  even: "You overaim and underaim about as often",
};

/** The jumps missed past the note and those missed short of it, a map each, measured in how far the hand moves. */
function OverUnder({ setup, error, retry, dates, plays }: {
  setup?: Schemas["SetupModel"];
  error: unknown;
  retry: () => unknown;
  dates: DayRange | null;
  plays: number;
}) {
  const filter = useMemo(() => (dates ? utcRange(dates) : {}), [dates]);
  const q = useAimOverUnder(filter);
  const d = q.data;
  const view = useMemo(() => (setup ? handView(setup) : null), [setup]);
  if (!view || !setup || !d) return <NoDrawing error={q.error ?? error} retry={q.error ? q.refetch : retry} />;
  const note = setupNote(view, setup);
  const clear = [...d.over.heat, ...d.under.heat].some((h) => h >= CLEAR_HEAT);
  return (
    <>
      <Facts>
        <PlaysFact counted={d.plays} all={plays} />
      </Facts>
      <ChartPanel className="drawing aim__jumpmaps" legend={<JumpHeatLegend />}>
        <JumpHeat view={view} data={d} />
      </ChartPanel>
      <div className="aim__text">
        {d.misses === 0 ? (
          <Verdict tone={d.jumps ? "good" : "muted"}>
            {d.jumps ? "No jump missed by aim" : "No jumps"} {dates ? "in the plays of these days." : "yet."}
          </Verdict>
        ) : (
          <Verdict tone={clear ? "bad" : "good"}>
            <strong>{LEAN[lean(d.over.misses, d.under.misses)]}</strong>: {int(d.over.misses)} missed jumps landed past the note, {int(d.under.misses)} short of it.
          </Verdict>
        )}
        <p className="aim__small">
          {int(d.misses)} missed of {int(d.jumps)} jumps counted; {int(d.beside)} landed beside the note, in neither map.
          {d.hard_plays > 0 && ` Left out: ${int(d.hard_plays)} ${d.hard_plays === 1 ? "play" : "plays"} more than ${d.above_level}★ above your level${d.level ? ` (${fmt(d.level, 2)}★)` : ""}.`}
          {note && (
            <>
              {" "}
              {note} <Link to="/gear">Open Gear</Link>
            </>
          )}
        </p>
      </div>
    </>
  );
}

const CLICKS_HINT = "Each dot is one click, measured from the centre of the circle. The white ring is the edge of the circle.";

function ClicksCard() {
  const [view, setView] = useState<"screen" | "movement">("screen");
  const { plays, played } = usePlays();
  const bounds = useMemo(() => starBounds(plays), [plays]);
  const [stars, setStars] = useState<[number, number] | null>(null);
  const [dates, setDates] = useState<DayRange | null>(null);
  // the chart follows the slider once it stops moving
  const [chosen, setChosen] = useState(stars);
  useEffect(() => {
    const t = setTimeout(() => setChosen(stars), 300);
    return () => clearTimeout(t);
  }, [stars]);
  const filter = useMemo(() => clickFilter(chosen, bounds, dates), [chosen, bounds, dates]);
  const q = useClicks(view, filter);
  const [low, high] = stars ?? bounds ?? [0, 0];
  const caption = q.data?.enough ? clicksCaption(q.data) : "";
  const said = q.data?.enough ? clicksSay(q.data) : null;
  return (
    <section className="card clicks-card aim__half">
      <SectionHead
        title="Where your clicks land"
        hint={caption ? `${CLICKS_HINT}\n\n${caption}` : CLICKS_HINT}
        actions={
          <Segmented
            size="sm"
            label="View"
            value={view}
            onChange={setView}
            options={[
              { value: "screen", label: "On screen" },
              { value: "movement", label: "Along the jump" },
            ]}
          />
        }
      />
      {/* each a label over a control, on the same lines */}
      <div className="aim__controls">
        <Played value={dates} onChange={setDates} played={played} label="Played" />
        {bounds && bounds[1] > bounds[0] && (
          <RangeSlider label="Star rating" min={bounds[0]} max={bounds[1]} step={0.1} value={[low, high]}
            onChange={setStars} format={(v) => `${v.toFixed(1)}★`} />
        )}
      </div>
      <Facts>
        {q.data && <PlaysFact counted={q.data.plays} all={plays.length} />}
        {bounds && <Fact label="Star rating" value={<>{low.toFixed(1)} to {high.toFixed(1)}<IconStar /></>} />}
      </Facts>
      {q.data ? (
        <ClicksView clicks={q.data} empty={Object.keys(filter).length ? "Not enough clicks in these plays" : undefined} />
      ) : (
        <NoDrawing error={q.error} retry={q.refetch} />
      )}
      <div className="aim__text">
        {said && (
          <Verdict tone="info">
            <strong>{said.where}</strong> {said.misses}
          </Verdict>
        )}
      </div>
    </section>
  );
}
