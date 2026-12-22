import { useCallback, useEffect, useMemo, useState } from "react";

import type { Schemas } from "../api/client";
import { useAim, useAimHeat, useAnalysedReplays, useClicks, useSetup } from "../api/queries";
import { Chart } from "../charts/Chart";
import { judgedBars } from "../charts/judged";
import type { ChartTheme } from "../charts/palette";
import { ClicksView } from "../components/Clicks";
import { ChartNote } from "../components/ChartNote";
import { TabletHeat } from "../components/TabletHeat";
import { type AimKind, aimSpot } from "../lib/practise";
import { ANGLE_SHORT, averageAlong, jumpAngle, jumpDirection, jumpDistance, overshoot, screenPart } from "../lib/aimWords";
import { clickFilter, clicksCaption, starBounds } from "../lib/clicks";
import { dayOf, utcRange, type DayRange } from "../lib/dateRange";
import { fmt, int, pct, signed } from "../lib/format";
import { mm, playfieldIn, ratio, setupNote, size, tabletView, type TabletView } from "../lib/tablet";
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

const HEAT_HINT =
  "Your tablet, its area (pink outline) and osu!'s playfield inside it (dashed), in small hexagons: grey where you miss as usual, pink where you miss clearly more often than your usual rate — the pinker, the more. Each miss is measured at its own spot against the notes around it, so a spot turns pink because more of its notes are missed, not because more notes are there or because you have more plays. Only the aim counts: the notes of a tight stream (circles overlapping) after its first, misses of the tapping (too early, too late, no press on the note) and plays far above your level are left out (the notes of spaced streams count: the cursor travels to each). Slider ends: the sliders whose head you hit, at their end. The tablet, the area and its position come from Setup.";

const CLEAR_HEAT = 0.3; // a spot this hot is clearly pink; fainter ones are what chance alone can colour

/** What the map left out, and why: "Left out: 1,204 notes inside streams …". */
function leftOut(d: Schemas["AimHeat"]): string {
  const o = d.left_out;
  const parts = [
    o.stream_notes > 0 && `${int(o.stream_notes)} notes of streams after their first, where the circles overlap (missing those is the tapping)`,
    o.tapping_misses > 0 && `${int(o.tapping_misses)} misses of the tapping (too early, too late or no press on the note)`,
    o.hard_plays > 0 &&
      `${int(o.hard_plays)} ${o.hard_plays === 1 ? "play" : "plays"} more than ${d.above_level}★ above your level${d.level ? ` (${fmt(d.level, 2)}★)` : ""}`,
  ].filter(Boolean);
  return parts.length ? `Left out: ${parts.join("; ")}.` : "";
}

/** Where on the tablet (or the screen) you miss: notes or slider ends, on the days chosen (#199). */
function TabletHeatCard() {
  const [kind, setKind] = useState<HeatKind>("misses");
  const [dates, setDates] = useState<DayRange | null>(null);
  const replays = useAnalysedReplays();
  const plays = useMemo(() => replays.data ?? [], [replays.data]);
  const played = useMemo(() => new Set(plays.flatMap((r) => (r.played_at ? [dayOf(r.played_at)] : []))), [plays]);
  const filter = useMemo(() => (dates ? utcRange(dates) : {}), [dates]);
  const q = useAimHeat(kind, filter);
  const setup = useSetup();
  const view = useMemo(() => (setup.data ? tabletView(setup.data) : null), [setup.data]);
  const what = kind === "misses" ? "notes" : "slider ends";
  const d = q.data;
  return (
    <Card
      className="tablet-heat-card"
      title={view && !view.area ? "Where you miss on the screen" : "Where you miss on your tablet"}
      hint={HEAT_HINT}
      actions={
        <Segmented
          label="Show"
          value={kind}
          onChange={setKind}
          options={[
            { value: "misses", label: "Misses" },
            { value: "slider_ends", label: "Slider ends" },
          ]}
        />
      }
    >
      <div className="aim-filters">
        <div className="labelled">
          <div className="labelled__head">
            <span className="field__label">Played</span>
            {d && plays.length > 0 && (
              <span className="labelled__value">
                {int(d.plays)} of {int(plays.length)} plays
              </span>
            )}
          </div>
          <DateRangePicker value={dates} onChange={setDates} played={played} label="Heat map dates" />
        </div>
      </div>
      {view && d ? (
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
            {leftOut(d)} {setupNote(view, setup.data)}
          </p>
          {setupNote(view, setup.data) && (
            <ButtonLink size="sm" to="/setup" className="tablet-heat-card__setup">
              Open Setup Settings
            </ButtonLink>
          )}
        </>
      ) : (
        <Skeleton className="grow" minHeight={300} />
      )}
      {view && setup.data && <AreaTiles view={view} setup={setup.data} />}
    </Card>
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
