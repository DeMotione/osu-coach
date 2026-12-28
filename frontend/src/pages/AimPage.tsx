import { useCallback, useEffect, useMemo, useState } from "react";

import type { Schemas } from "../api/client";
import { useAim, useAimHeat, useAimOverUnder, useAnalysedReplays, useClicks, useSetup } from "../api/queries";
import { Chart } from "../charts/Chart";
import { judgedBars } from "../charts/judged";
import type { ChartTheme } from "../charts/palette";
import { ClicksView } from "../components/Clicks";
import { ChartNote } from "../components/ChartNote";
import { JumpHeat } from "../components/JumpHeat";
import { TabletHeat } from "../components/TabletHeat";
import { type AimKind, aimSpot } from "../lib/practise";
import { ANGLE_SHORT, averageAlong, jumpAngle, jumpDirection, jumpDistance, overshoot, screenPart } from "../lib/aimWords";
import { clickFilter, clicksCaption, starBounds } from "../lib/clicks";
import { dayOf, utcRange, type DayRange } from "../lib/dateRange";
import { fmt, int, pct, signed } from "../lib/format";
import { CLEAR_HEAT, lean } from "../lib/jumpMap";
import { handView, mm, playfieldIn, ratio, setupNote, size, tabletView, type TabletView } from "../lib/tablet";
import { judge, type Judged, listed, MIN_NOTES, share, times, weakest } from "../lib/verdict";
import { ButtonLink, Card, DateRangePicker, Page, PractiseLink, QueryView, RangeSlider, Row, Segmented, Skeleton, Stat, Tiles, Verdict } from "../shared";

export default function AimPage() {
  const q = useAim();
  return (
    <Page title="Aim">
      <QueryView query={q}>{(aim) => <AimBody aim={aim} />}</QueryView>
    </Page>
  );
}

type Groups = { directions: Judged[]; distances: Judged[]; angles: Judged[]; quadrants: Judged[] };

function AimBody({ aim }: { aim: Schemas["AimPage"] }) {
  const k = aim.kpis;
  const groups: Groups = useMemo(
    () => ({
      directions: judge(aim.directions.map((d) => ({ label: d.direction, rate: d.miss_rate, n: d.objects }))),
      distances: judge(aim.distances.map((d) => ({ label: d.bin, rate: d.miss_rate, n: d.objects }))),
      angles: judge(aim.angles.map((a) => ({ label: a.bin, rate: a.miss_rate, n: a.objects }))),
      quadrants: judge(aim.quadrants.map((q) => ({ label: q.quadrant, rate: q.miss_rate, n: q.objects }))),
    }),
    [aim],
  );
  return (
    <>
      <Tiles n={3}>
        <Stat label="Jump miss rate" value={pct(k.jump_miss_rate)} />
        <Stat label="Near misses" value={pct(k.near_miss_share, 0)} hint="Aim misses that landed within a 1.4 radius of the circle, where the base circle size is 1." />
        <Stat label="Jump distance error" value={signed(k.jump_along_pct, 1, "%")} hint="Median over/undershoot along the jump direction, as % of the jump length." />
      </Tiles>
      <TabletHeatCard />
      <WeakSpotsCard groups={groups} />
      <Row>
        <ClicksCard />
        <DirectionsCard groups={groups.directions} />
      </Row>
      <Row>
        <DistanceCard groups={groups.distances} rows={aim.distances} />
        <AnglesCard groups={groups.angles} />
      </Row>
    </>
  );
}

type HeatKind = Schemas["AimHeat"]["kind"];
type Shown = HeatKind | "over_under";

const HEAT_HINT =
  "Your tablet, its area (pink outline) and osu!'s playfield inside it (dashed), in small hexagons: grey where you miss as usual, pink where you miss clearly more often than your usual rate — the pinker, the more. Each miss is measured at its own spot against the notes around it, so a spot turns pink because more of its notes are missed, not because more notes are there or because you have more plays. Only the aim counts: the notes of a tight stream (circles overlapping) after its first, misses of the tapping (too early, too late, no press on the note) and plays far above your level are left out (the notes of spaced streams count: the cursor travels to each). Slider ends: the sliders whose head you hit, at their end. The tablet, the area and its position come from Setup.";

const OVER_UNDER_HINT =
  "The jumps you miss with your click past the note (overaim) and short of it (underaim), a map each. The dot in the middle is where your cursor starts; every hexagon is a jump that far in that direction, so the left edge is a long jump to the left. Coloured where you miss that way clearly more often than on your average jump. Misses that landed more to the side of the note than past or short of it are in neither. Counted: notes 1+ circle width from the previous one, not the later notes of tight streams, nor plays far above your level. The rings are how far your hand moves, from the tablet area or the mouse DPI and sensitivity in Setup.";

/** "2 plays more than 1.5★ above your level (5.20★)" */
const hardPlays = (n: number, above: number, level: number | null) =>
  `${int(n)} ${n === 1 ? "play" : "plays"} more than ${above}★ above your level${level ? ` (${fmt(level, 2)}★)` : ""}`;

/** What the map left out, and why: "Left out: 1,204 notes inside streams …". */
function leftOut(d: Schemas["AimHeat"]): string {
  const o = d.left_out;
  const parts = [
    o.stream_notes > 0 && `${int(o.stream_notes)} notes of streams after their first, where the circles overlap (missing those is the tapping)`,
    o.tapping_misses > 0 && `${int(o.tapping_misses)} misses of the tapping (too early, too late or no press on the note)`,
    o.hard_plays > 0 && hardPlays(o.hard_plays, d.above_level, d.level),
  ].filter(Boolean);
  return parts.length ? `Left out: ${parts.join("; ")}.` : "";
}

/** Where the aim fails, on the days chosen (#199): the notes or slider ends missed, on the tablet (or the screen), or
 * the jumps overaimed and underaimed. A mouse has no place on the screen, only its movement: a mouse player sees the
 * over- and underaim first. */
function TabletHeatCard() {
  const [chosen, setChosen] = useState<Shown | null>(null);
  const [dates, setDates] = useState<DayRange | null>(null);
  const setup = useSetup();
  const s = setup.data;
  const mouse = s?.device === "mouse";
  const shown = chosen ?? (mouse ? "over_under" : "misses");
  const jumps = { value: "over_under" as const, label: "Over / underaim" };
  const places = [
    { value: "misses" as const, label: "Misses" },
    { value: "slider_ends" as const, label: "Slider ends" },
  ];
  const body = { setup: s, dates, setDates };
  return (
    <Card
      className="tablet-heat-card"
      title={
        shown === "over_under" ? "Where you overaim and underaim" : s && !tabletView(s).area ? "Where you miss on the screen" : "Where you miss on your tablet"
      }
      hint={shown === "over_under" ? OVER_UNDER_HINT : HEAT_HINT}
      actions={<Segmented<Shown> label="Show" value={shown} onChange={setChosen} options={mouse ? [jumps, ...places] : [...places, jumps]} />}
    >
      {!s ? <Skeleton className="grow" minHeight={300} /> : shown === "over_under" ? <OverUnder {...body} setup={s} /> : <Places {...body} setup={s} kind={shown} />}
      {s && <AreaTiles view={tabletView(s)} setup={s} />}
    </Card>
  );
}

interface HeatBody {
  setup: Schemas["SetupModel"];
  dates: DayRange | null;
  setDates: (d: DayRange | null) => void;
}

/** The days a map counts, and how many of the plays that is (``counted``). */
function HeatDates({ dates, setDates, counted }: Omit<HeatBody, "setup"> & { counted?: number }) {
  const replays = useAnalysedReplays();
  const plays = useMemo(() => replays.data ?? [], [replays.data]);
  const played = useMemo(() => new Set(plays.flatMap((r) => (r.played_at ? [dayOf(r.played_at)] : []))), [plays]);
  return (
    <div className="aim-filters">
      <div className="labelled">
        <div className="labelled__head">
          <span className="field__label">Played</span>
          {counted !== undefined && plays.length > 0 && (
            <span className="labelled__value">
              {int(counted)} of {int(plays.length)} plays
            </span>
          )}
        </div>
        <DateRangePicker value={dates} onChange={setDates} played={played} label="Heat map dates" />
      </div>
    </div>
  );
}

/** What the drawing assumes for want of a setting, and the way to it. */
function SetupLink({ note }: { note: string }) {
  return note ? (
    <ButtonLink size="sm" to="/setup" className="tablet-heat-card__setup">
      Open Setup Settings
    </ButtonLink>
  ) : null;
}

/** The notes or slider ends missed, where they are on the tablet (or the screen). */
function Places({ kind, setup, dates, setDates }: HeatBody & { kind: HeatKind }) {
  const filter = useMemo(() => (dates ? utcRange(dates) : {}), [dates]);
  const d = useAimHeat(kind, filter).data;
  const view = useMemo(() => tabletView(setup), [setup]);
  const note = setupNote(view, setup);
  const what = kind === "misses" ? "notes" : "slider ends";
  return (
    <>
      <HeatDates dates={dates} setDates={setDates} counted={d?.plays} />
      {d ? (
        <>
          {d.notes === 0 ? (
            <Verdict tone="muted">{dates ? `No ${what} in the plays of these days.` : `No ${what} yet.`}</Verdict>
          ) : d.heat.some((h) => h >= CLEAR_HEAT) ? (
            <Verdict tone="bad">
              The <strong>pink spots</strong> are where you miss {kind === "misses" ? "your aim" : "slider ends"} clearly more often than your usual {pct(d.average)}: the pinker, the more.
            </Verdict>
          ) : (
            <Verdict tone="good">
              No spot stands out: you miss {kind === "misses" ? "about as often" : "slider ends about as often"} all over the playfield ({pct(d.average)}).
            </Verdict>
          )}
          <TabletHeat view={view} data={d} what={what} />
          <p className="small muted">
            {d.notes > 0 && `${int(d.misses)} ${kind === "misses" ? "aim misses" : "missed"} of ${int(d.notes)} ${what} counted. `}
            {leftOut(d)} {note}
          </p>
          <SetupLink note={note} />
        </>
      ) : (
        <Skeleton className="grow" minHeight={300} />
      )}
    </>
  );
}

const LEAN = {
  over: "You overaim more than you underaim",
  under: "You underaim more than you overaim",
  even: "You overaim and underaim about as often",
};

/** The jumps missed past the note and those missed short of it, a map each. */
function OverUnder({ setup, dates, setDates }: HeatBody) {
  const filter = useMemo(() => (dates ? utcRange(dates) : {}), [dates]);
  const q = useAimOverUnder(filter);
  const d = q.data;
  const view = useMemo(() => handView(setup), [setup]);
  const note = setupNote(view, setup);
  const clear = d && [...d.over.heat, ...d.under.heat].some((h) => h >= CLEAR_HEAT);
  return (
    <>
      <HeatDates dates={dates} setDates={setDates} counted={d?.plays} />
      {d ? (
        <>
          {d.misses === 0 ? (
            <Verdict tone={d.jumps ? "good" : "muted"}>
              {d.jumps ? "No jump missed by aim" : "No jumps"} {dates ? "in the plays of these days." : "yet."}
            </Verdict>
          ) : (
            <Verdict tone={clear ? "bad" : "good"}>
              <strong>{LEAN[lean(d.over.misses, d.under.misses)]}</strong>: {int(d.over.misses)} missed jumps landed past the note, {int(d.under.misses)} short of it.
            </Verdict>
          )}
          <JumpHeat view={view} data={d} />
          <p className="small muted">
            {int(d.misses)} missed of {int(d.jumps)} jumps counted; {int(d.beside)} landed beside the note, in neither map.
            {d.hard_plays > 0 && ` Left out: ${hardPlays(d.hard_plays, d.above_level, d.level)}.`} {note}
          </p>
          <SetupLink note={note} />
        </>
      ) : (
        <Skeleton className="grow" minHeight={300} />
      )}
    </>
  );
}

/** The area in use and where it sits (a tablet), or the screen and the mouse's settings. */
function AreaTiles({ view, setup: s }: { view: TabletView; setup: Schemas["SetupModel"] }) {
  const screenW = s.screen_w_px || 1920;
  const screenH = s.screen_h_px || 1080;
  const fix = "not set in Setup";
  if (s.device !== "tablet") {
    const pf = playfieldIn(screenW, screenH, view.surface);
    return (
      <Tiles n={4}>
        <Stat label="Screen" value={`${screenW} × ${screenH}`} note="px" />
        <Stat label="Playfield" value={`${Math.round(pf.w)} × ${Math.round(pf.h)}`} note="px: where the notes are" />
        <Stat label="Mouse DPI" value={s.mouse_dpi ? int(s.mouse_dpi) : "–"} note={s.mouse_dpi ? undefined : fix} />
        <Stat label="osu! sensitivity" value={s.ingame_sens ? `${s.ingame_sens}×` : "–"} note={s.ingame_sens ? undefined : fix} />
      </Tiles>
    );
  }
  const a = view.area;
  const tw = s.tablet_w_mm;
  const th = s.tablet_h_mm;
  return (
    <Tiles n={4}>
      <Stat label="Area" value={a ? `${size(a.w, a.h)} mm` : "–"} note={a ? `playfield ${size(view.playfield.w, view.playfield.h)} mm` : fix} />
      <Stat
        label="Position"
        value={a && !view.assumed && view.tablet ? `${mm(a.x + a.w / 2)}, ${mm(a.y + a.h / 2)} mm` : "–"}
        note={a && !view.assumed && view.tablet ? "centre, from the tablet's top-left corner" : fix}
      />
      <Stat label="Aspect" value={a ? ratio(a.w, a.h) : "–"} note={`screen ${ratio(screenW, screenH)}`} />
      <Stat
        label="Covers"
        value={a && tw && th ? pct((a.w * a.h) / (tw * th), 0) : "–"}
        note={tw && th ? `of ${size(tw, th)} mm` : fix}
      />
    </Tiles>
  );
}

const BAR_HINT =
  "Red = you miss clearly more of these than usual, green = clearly fewer, grey = as usual, faint with a ? = too few jumps to tell.";

/** Every kind of jump that is clearly worse than your usual, the most misses it costs you first. */
function WeakSpotsCard({ groups }: { groups: Groups }) {
  const spots = useMemo(() => {
    const named = (gs: Judged[], name: (l: string) => string, kind: AimKind) =>
      weakest(gs).map((g) => ({ ...g, name: name(g.label), kind, practise: aimSpot(kind, g.label) }));
    return [
      ...named(groups.directions, jumpDirection, "direction"),
      ...named(groups.distances, jumpDistance, "distance"),
      ...named(groups.angles, jumpAngle, "angle"),
      ...named(groups.quadrants, screenPart, "quadrant"),
    ].sort((a, b) => (b.rate! - (b.usual ?? 0)) * b.n - (a.rate! - (a.usual ?? 0)) * a.n).slice(0, 4);
  }, [groups]);
  const top = spots[0];
  return (
    <Card
      title="Aim weak spots"
      hint="Every kind of jump (direction, distance, angle, part of the screen) you miss clearly more of than usual, the one costing you the most misses first. Clearly = enough jumps that it isn't chance. Practise makes a playlist of maps full of that kind of jump (a direction no map statistic tells)."
    >
      {top ? (
        <>
          <Verdict tone="bad" value={share(top.rate)} practise={top.practise}>
            Your weakest jumps: <strong>{top.name}</strong> — {share(top.rate)} missed, {times(top.ratio)} your average {share(top.usual)}.
          </Verdict>
          {spots.length > 1 && (
            <ul className="weak-list" aria-label="Other weak spots">
              {spots.slice(1).map((g) => (
                <li key={`${g.kind}:${g.label}`}>
                  <span className="weak-list__what">{g.name.charAt(0).toUpperCase() + g.name.slice(1)}</span>
                  <span className="weak-list__rate">{share(g.rate)}</span>
                  <span className="weak-list__more">{times(g.ratio)} your average · {int(g.n)} notes</span>
                  {g.practise && <PractiseLink practise={g.practise}>Practise</PractiseLink>}
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <Verdict tone="good">
          No kind of jump stands out: you miss about as much of every direction, distance, angle and part of the screen.
        </Verdict>
      )}
    </Card>
  );
}

function DirectionsCard({ groups }: { groups: Judged[] }) {
  const build = useCallback(
    (t: ChartTheme) => judgedBars({ groups, unit: "jumps", sideways: true, describe: jumpDirection }, t),
    [groups],
  );
  const bad = weakest(groups);
  return (
    <Card title="Miss rate by jump direction" hint={`The direction the cursor moves in to reach the note (jumps of 1+ circle), worst on top. ${BAR_HINT}`}>
      {bad.length ? (
        <Verdict tone="bad" value={share(bad[0].rate)}>
          Jumps moving <strong>{listed(bad.map((g) => g.label))}</strong>: you miss {times(bad[0].ratio)} your average.
        </Verdict>
      ) : (
        <Verdict tone="good">No direction stands out: you miss about the same whichever way you move.</Verdict>
      )}
      <Chart build={build} height={300} label="Miss rate by jump direction" />
      <ChartNote groups={groups} />
    </Card>
  );
}

function DistanceCard({ groups, rows }: { groups: Judged[]; rows: Schemas["DistanceRow"][] }) {
  const build = useCallback(
    (t: ChartTheme) => judgedBars({ groups, unit: "jumps", axisName: "distance from the previous note (circle widths)", describe: jumpDistance }, t),
    [groups],
  );
  const bad = weakest(groups);
  const shoot = overshoot(averageAlong(rows, MIN_NOTES));
  return (
    <Card title="By jump distance" hint={`How far the note is from the previous one, in circle widths. ${BAR_HINT}`}>
      {bad.length ? (
        <Verdict tone="bad" value={share(bad[0].rate)}>
          <strong>{capital(jumpDistance(bad[0].label))}</strong>: {times(bad[0].ratio)} your average miss rate. {shoot}
        </Verdict>
      ) : (
        <Verdict tone="good">No jump length stands out. {shoot}</Verdict>
      )}
      <Chart build={build} height={300} label="Miss rate by jump distance" />
      <ChartNote groups={groups} />
    </Card>
  );
}

function AnglesCard({ groups }: { groups: Judged[] }) {
  const short = useMemo(() => groups.map((g) => ({ ...g, label: ANGLE_SHORT[g.label] ?? g.label })), [groups]);
  const build = useCallback(
    (t: ChartTheme) =>
      judgedBars({ groups: short, unit: "jumps", axisName: "angle between one jump and the next", describe: (l) => jumpAngle(Object.keys(ANGLE_SHORT).find((k) => ANGLE_SHORT[k] === l) ?? l) }, t),
    [short],
  );
  const bad = weakest(groups);
  return (
    <Card
      title="By angle between jumps"
      hint={`Sharp turn = back-and-forth jumps, keeps going = jumps that continue in one direction. ${BAR_HINT}`}
    >
      {bad.length ? (
        <Verdict tone="bad" value={share(bad[0].rate)}>
          <strong>{capital(jumpAngle(bad[0].label))}</strong>: {times(bad[0].ratio)} your average miss rate.
        </Verdict>
      ) : groups.some((g) => g.standing !== "few") ? (
        <Verdict tone="good">No kind of turn stands out: sharp and wide jumps cost you about the same.</Verdict>
      ) : (
        <Verdict tone="muted">Not enough jumps yet to compare the angles.</Verdict>
      )}
      <Chart build={build} height={300} label="Miss rate by angle between jumps" />
      <ChartNote groups={groups} />
    </Card>
  );
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const CLICKS_HINT = "The click that hit each note and the closest click of each aim miss, in circle radii from the note's centre.";

function ClicksCard() {
  const [view, setView] = useState<"screen" | "movement">("screen");
  const replays = useAnalysedReplays();
  const plays = useMemo(() => replays.data ?? [], [replays.data]);
  const bounds = useMemo(() => starBounds(plays), [plays]);
  const played = useMemo(() => new Set(plays.flatMap((r) => (r.played_at ? [dayOf(r.played_at)] : []))), [plays]);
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
  return (
    <Card
      className="clicks-card"
      title="Where your clicks land"
      hint={caption ? `${CLICKS_HINT}\n\n${caption}` : CLICKS_HINT}
      actions={
        <Segmented
          label="View"
          value={view}
          onChange={setView}
          options={[
            { value: "screen", label: "On screen" },
            { value: "movement", label: "Along the jump" },
          ]}
        />
      }
    >
      {/* two equal columns, each a label and its value over a control, one column on narrow cards */}
      <div className="aim-filters">
        {bounds && bounds[1] > bounds[0] && (
          <RangeSlider label="Star rating" min={bounds[0]} max={bounds[1]} step={0.1} value={[low, high]}
            onChange={setStars} format={(v) => `${v.toFixed(1)}★`} />
        )}
        <div className="labelled">
          <div className="labelled__head">
            <span className="field__label">Played</span>
            {q.data && plays.length > 0 && (
              <span className="labelled__value">
                {int(q.data.plays)} of {int(plays.length)} plays
              </span>
            )}
          </div>
          <DateRangePicker value={dates} onChange={setDates} played={played} label="Played" />
        </div>
      </div>
      {q.data ? (
        <ClicksView clicks={q.data} empty={Object.keys(filter).length ? "Not enough clicks in these plays" : undefined} />
      ) : (
        <Skeleton className="grow" minHeight={360} />
      )}
    </Card>
  );
}
