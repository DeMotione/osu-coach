import { type CSSProperties, type ReactNode, useCallback, useMemo, useState } from "react";

import type { Schemas } from "../api/client";
import { useOverview, useSettings, useTapping } from "../api/queries";
import { Chart } from "../charts/Chart";
import { type ChartTheme, chartTheme } from "../charts/palette";
import {
  cleanAt,
  fallBehindChart,
  fallBehindSpeedChart,
  lengthLines,
  speedLines,
  type StaminaLine,
  streamSpeedChart,
  timingChart,
  type TimingScale,
} from "../charts/tapping";
import { fmt, pct, signed, span } from "../lib/format";
import { streamLengths, streamSpeeds } from "../lib/practise";
import { bpmRanges, type Client, groupWords, keySharesFor, keysVerdict, lateInMap, streamSpeedFacts, timingAt, timingVerdict } from "../lib/tappingWords";
import { useTheme } from "../lib/theme";
import { listed } from "../lib/verdict";
import {
  BigAnswer,
  ChartPanel,
  EmptyState,
  Hint,
  Legend,
  type LegendItem,
  Numbers,
  Page,
  PractiseLink,
  QueryView,
  SectionHead,
  Segmented,
  SideNumber,
  Slider,
  Stat,
} from "../shared";

type Tapping = Schemas["TappingPage"];

/** At which speed do my streams wobble? */
export default function TappingPage() {
  const q = useTapping();
  return (
    <Page title="Tapping">
      <QueryView query={q} tiles={6}>
        {(t) => <TappingBody t={t} />}
      </QueryView>
    </Page>
  );
}

function TappingBody({ t }: { t: Tapping }) {
  // the keys are named as the osu! version chosen records them, and only its plays are shown then (#189); until a
  // version is chosen the plays of both are, with their keys as recorded
  const settings = useSettings().data;
  const client = settings?.client_chosen ? settings.client : undefined;
  return (
    <div className="tapping">
      <YourTapping t={t} />
      <TimingCard h={t.timing} />
      <KeysCard keys={t.keys} alternation={t.kpis.alternation_in_streams} client={client} />
      <StreamSpeedCard sp={t.stream_speed} />
      <StaminaCard fb={t.fall_behind} late={lateInMap(t.streams_over_time)} />
      <LengthsCard fb={t.fall_behind} />
    </div>
  );
}

/** The answer in a sentence under a chart: its first words white. */
function Answer({ lead, children }: { lead?: ReactNode; children?: ReactNode }) {
  return (
    <p>
      {lead && <span>{lead}</span>} {children}
    </p>
  );
}

function YourTapping({ t }: { t: Tapping }) {
  const k = t.kpis;
  const { best, worst } = streamSpeedFacts(t.stream_speed);
  const ur = (r: { ur: number | null }) => fmt(r.ur, 0);
  const answer = worst
    ? { value: `${worst.bpm} BPM`, words: "wobbles the most", note: `Your streams reach an unstable rate of ${ur(worst)} there.` }
    : best
      ? { value: `${best.bpm} BPM`, words: "is your best controlled speed", note: `Your streams have an unstable rate of ${ur(best)} there. No speed sticks out as a weak one.` }
      : { value: fmt(k.ur, 0), words: "unstable rate", note: "Not enough streams yet to tell at which speed they wobble." };
  return (
    <section className="card tapping__answer">
      <SectionHead title="Your tapping" hint="From all your analysed replays." />
      <BigAnswer {...answer} tone={worst ? "bad" : undefined}>
        {best && <SideNumber value={fmt(k.ur, 0)} label="Unstable rate" hint="10 x timing spread (ms), lower is better." note="All notes" />}
        <SideNumber value={fmt(k.ur_single, 0)} label="On single notes" note="Unstable rate" />
        <SideNumber value={fmt(k.ur_streams, 0)} label="In streams" note="Unstable rate" />
        <SideNumber value={pct(k.three_hundred_rate_single, 0)} label="300s" note="On single notes" />
      </BigAnswer>
    </section>
  );
}

function TimingCard({ h }: { h: Schemas["TimingHistogram"] }) {
  const [scale, setScale] = useState<TimingScale>("normal");
  const [share, setShare] = useState(3);
  const [at, setAt] = useState<number | null>(null);
  const build = useCallback((th: ChartTheme) => timingChart(h, scale, share, th), [h, scale, share]);
  const events = useMemo(
    () => ({
      updateAxisPointer: (p: unknown) => {
        const i = (p as { axesInfo?: { axisDim: string; value: number }[] }).axesInfo?.find((a) => a.axisDim === "x")?.value;
        setAt(i !== undefined && i >= 0 && i < h.centers.length ? i : null);
      },
      globalout: () => setAt(null),
    }),
    [h],
  );
  const said = timingVerdict(h.mean);
  const average = signed(h.mean, 1, " ms");
  return (
    <section className="card tapping__timing">
      <SectionHead
        title="Hit timing"
        hint="How early or late every hit was. The pink line is your average."
        actions={
          <>
            {said?.tone === "bad" && <PractiseLink practise={{ skill: "accuracy" }} />}
            <Segmented
              size="sm"
              label="Scale"
              value={scale}
              onChange={setScale}
              options={[
                { value: "normal", label: "Normal" },
                { value: "zoom", label: "Zoom in" },
                { value: "log", label: "Log" },
              ]}
            />
          </>
        }
      />
      <Numbers>
        <Stat label="Average timing" value={average} />
        <div className="tapping__score tapping__score--300"><Stat label="300" value={pct(h.share300, 0)} /></div>
        <div className="tapping__score tapping__score--100"><Stat label="100" value={pct(h.share100, 0)} /></div>
        <div className="tapping__score tapping__score--50"><Stat label="50" value={pct(h.share50, 1)} /></div>
      </Numbers>
      <ChartPanel className="tapping__panel">
        <div className="tapping__chart-head">
          <h3>{scale === "log" ? "All your hits, on a log scale" : scale === "zoom" ? `Up to ${share}% of the highest bar` : "All your hits"}</h3>
          <p>{at === null ? "Move over the graph to see the numbers" : timingAt(h, at)}</p>
        </div>
        {scale === "zoom" && (
          <Slider min={1} max={100} step={1} value={share} onChange={setShare} label="Show up to this share of the highest bar" format={(v) => `${v}%`} />
        )}
        <Chart build={build} events={events} height={220} label={`Hit timing, how many hits at each ms. Your average is ${average}`} />
        <p className="tapping__ends">
          <span>Early</span> <b>Milliseconds (ms)</b> <span>Late</span>
        </p>
      </ChartPanel>
      <div className="tapping__text">
        {said && <Answer lead={said.lead}>{said.more}</Answer>}
        <p className="tapping__small">The edges between the colours move with OD and speed mods, so they overlap a little.</p>
      </div>
    </section>
  );
}

/** What the key names mean, for the osu! version played (#189). lazer's two say it themselves. */
const KEY_NAMES: Record<Client | "both", string> = {
  lazer: "",
  stable: " K1 and K2 are keyboard keys, M1 and M2 are mouse or pen buttons.",
  both: " K is a keyboard key, M a mouse or pen button. L and R come from lazer, which only records left and right.",
};
const KEYS: Record<string, string> = { L: "Left", R: "Right", K1: "Key 1", K2: "Key 2", M1: "Button 1", M2: "Button 2" };
const KEY_ORDER = Object.keys(KEYS);

/** The presses on bursts and streams apart from the rest (#156), with the keys named as the osu! version played
 * records them (#189): ``client`` (none: as the replays recorded them). */
export function KeysCard({ keys, alternation, client }: { keys: Schemas["KeyUsage"]; alternation: number | null; client?: Client }) {
  const named = (g: Schemas["KeyGroup"]) => ({ ...g, shares: keySharesFor(g.shares, client) });
  const shown = { ...keys, streams: named(keys.streams), other: named(keys.other) };
  const said = keysVerdict(shown, alternation);
  const pressed = keys.streams.presses + keys.other.presses > 0;
  return (
    <section className="card tapping__keys">
      <SectionHead title="Keys" hint={`Which key you tap with, and how long you hold it.${KEY_NAMES[client ?? "both"]}`} />
      {!pressed ? (
        <EmptyState title="No key presses recorded" />
      ) : (
        <>
          <Numbers>
            <Stat label="Alternation" value={pct(alternation, 0)} hint="Share of stream notes hit with the other key than the previous note." />
            <Stat label="Hold in streams" value={fmt(keys.streams.hold_ms, 0, " ms")} hint="Median press length in streams and bursts, in real time." />
            <Stat label="Hold on other notes" value={fmt(keys.other.hold_ms, 0, " ms")} hint="Median press length on the other notes, in real time." />
            <Stat label="Chatter" value={fmt(keys.chatter_per_1000, 1)} hint="Double presses a few ms apart, counted per 1000 presses: a switch or rapid-trigger setting that bounces." />
          </Numbers>
          <ChartPanel className="tapping__panel">
            <h3>How often you use each key</h3>
            <div className="key-groups">
              <KeyGroupShares title="Streams and bursts" group={shown.streams} empty="No streams or bursts in your replays yet." />
              <KeyGroupShares title="Other notes" group={shown.other} empty="Only streams and bursts so far." />
            </div>
          </ChartPanel>
          <div className="tapping__text">{said && <Answer lead={said.lead}>{said.more}</Answer>}</div>
        </>
      )}
    </section>
  );
}

function KeyGroupShares({ title, group, empty }: { title: string; group: Schemas["KeyGroup"]; empty: string }) {
  const shares = [...group.shares].sort((a, b) => KEY_ORDER.indexOf(a.key) - KEY_ORDER.indexOf(b.key));
  return (
    <section aria-label={title}>
      <h4>{title}</h4>
      {shares.length ? (
        <ul className="key-shares" aria-label={`Share of presses per key: ${title.toLowerCase()}`}>
          {shares.map((s) => {
            const width = { "--at": `${s.share * 100}%` } as CSSProperties;
            return (
              <li key={s.key}>
                <span className="key-shares__key">{s.key}</span>
                <span className="key-shares__name">{KEYS[s.key] ?? s.key}</span>
                <span className="key-shares__track"><i style={width} /></span>
                <b>{Math.round(s.share * 100)}%</b>
              </li>
            );
          })}
        </ul>
      ) : (
        <p>{empty}</p>
      )}
    </section>
  );
}

function StreamSpeedCard({ sp }: { sp: Schemas["StreamSpeed"] | null }) {
  const build = useCallback((th: ChartTheme) => (sp ? streamSpeedChart(sp, th) : {}), [sp]);
  const { rows, best, weak } = streamSpeedFacts(sp);
  const bpms = weak.map((r) => r.bpm);
  const line = sp && cleanAt(sp);
  const legend: LegendItem[] = [
    ...(rows.some((r) => r.ur_trend !== null) ? [{ label: "Expected from your other speeds", color: "text", line: "dashed" } as const] : []),
    ...(weak.length ? [{ label: "Weak spot", color: "bad" } as const] : []),
    { label: "Best control, lowest UR", color: "below" },
    ...(line ? [{ label: "Clean up to here", color: "good", line: "dashed" } as const] : []),
  ];
  return (
    <section className="card tapping__speed">
      <SectionHead
        title="Stream speed"
        hint="How evenly you tap streams at each speed. Blue is the speed with your lowest unstable rate. Red speeds are clearly worse than your other speeds predict. A speed with too few notes to tell is left out."
        actions={weak.length > 0 && <PractiseLink practise={streamSpeeds(bpms)} />}
      />
      {!sp || !best ? (
        <EmptyState title="Not enough streams yet">Streams of 7+ notes in a row: not enough of them in these replays yet.</EmptyState>
      ) : (
        <>
          <ChartPanel className="tapping__panel" legend={<Legend items={legend} />}>
            <h3>Unstable rate at each speed, lower is better</h3>
            <Chart
              build={build}
              height={360}
              label={`Unstable rate by stream speed. Best control: ${best.bpm} BPM with ${fmt(best.ur, 0)}.${weak.length ? ` Weak spots: ${weak.map((r) => `${r.bpm} BPM ${fmt(r.ur, 0)}`).join(", ")}` : ""}`}
            />
          </ChartPanel>
          <div className="tapping__text">
            <p>
              {weak.length > 0 ? (
                <>
                  <span>Your streams wobble at {listed(bpmRanges(bpms))} BPM.</span> Your timing spreads clearly more there than at your other speeds.
                  Practise streams at exactly those speeds.{" "}
                </>
              ) : (
                <>
                  <span>Your streams are steady,</span> with no speed that sticks out.{" "}
                </>
              )}
              {!line && sp.comfort_bpm !== null && `They are clean up to about ${fmt(sp.comfort_bpm, 0)} BPM. `}
              {!weak.length && sp.limit_bpm !== null && `Tapping breaks down from about ${fmt(sp.limit_bpm, 0)} BPM. `}
              <span>Your best control is at {best.bpm} BPM,</span> with an unstable rate of {fmt(best.ur, 0)}.
            </p>
          </div>
        </>
      )}
    </section>
  );
}

function StaminaCard({ fb, late }: { fb: Schemas["FallBehind"]; late: string | null }) {
  const { dark } = useTheme();
  const [by, setBy] = useState<"length" | "speed">("length");
  const bySpeed = by === "speed" && fb.by_speed.length >= 3;
  const build = useCallback((th: ChartTheme) => (bySpeed ? fallBehindSpeedChart(fb, th) : fallBehindChart(fb, th)), [fb, bySpeed]);
  const hint = "How far off your taps are at each note of a stream. A line that rises means you lose precision.";
  if (!fb.available)
    return (
      <section className="card tapping__stamina">
        <SectionHead title="Stamina in long streams" hint={hint} />
        <EmptyState title="Not enough long streams yet">Streams of 16+ notes: not enough of them in these replays yet.</EmptyState>
        <TempoKept />
      </section>
    );
  return (
    <section className="card tapping__stamina">
      <SectionHead
        title="Stamina in long streams"
        hint={hint}
        actions={
          <Segmented
            size="sm"
            label="Compare"
            value={bySpeed ? "speed" : "length"}
            onChange={setBy}
            options={[
              { value: "length", label: "By length" },
              { value: "speed", label: "By speed", disabled: fb.by_speed.length < 3 },
            ]}
          />
        }
      />
      <ChartPanel
        className="tapping__panel"
        legend={<StaminaLegend lines={bySpeed ? speedLines(fb, chartTheme(dark)) : lengthLines(fb)} fb={fb} start={!bySpeed && !!fb.start_note} />}
      >
        <h3>{bySpeed ? "Error at each note, in % of the time between notes" : "Average error at each note of the stream"}</h3>
        <Chart build={build} height={250} label={bySpeed ? "Error by note number, one line per stream speed" : "Average error by note number, one line per stream length"} />
      </ChartPanel>
      <div className="tapping__text">
        {bySpeed ? <SpeedAnswer fb={fb} /> : <LengthAnswer fb={fb} late={late} />}
        <TempoKept />
      </div>
    </section>
  );
}

/** Which line is which; pointing at a speed says how its error grows. */
function StaminaLegend({ lines, fb, start }: { lines: StaminaLine[]; fb: Schemas["FallBehind"]; start: boolean }) {
  const grows = (group: string) => {
    const g = fb.by_speed_groups.find((x) => x.group === group);
    return g && `${groupWords(group)}: from ${g.first.toFixed(0)}% to ${g.last.toFixed(0)}% of the time between notes by note ${g.notes}.`;
  };
  return (
    <ul className="legend">
      {lines.map((l) => {
        const key = { "--key": l.color } as CSSProperties;
        const name = <>{l.label}{l.worst && ", gives in most"}</>;
        const more = grows(l.group);
        return (
          <li key={l.group} className="legend__item">
            <span className="legend__key legend__key--dot" style={key} aria-hidden="true" />
            {more ? <Hint text={more}>{name}</Hint> : name}
          </li>
        );
      })}
      {start && (
        <li className="legend__item">
          <span className="legend__key legend__key--bad legend__key--dashed tapping__upright" aria-hidden="true" /> Your stamina gives in here
        </li>
      )}
    </ul>
  );
}

function LengthAnswer({ fb, late }: { fb: Schemas["FallBehind"]; late: string | null }) {
  const at = fb.bpm ? ` at about ${fmt(fb.bpm, 0)} BPM` : "";
  if (fb.start_note)
    return (
      <Answer lead={`Your stamina gives in after about ${fb.start_note} notes`}>
        {fb.start_seconds !== null && `(about ${fb.start_seconds.toFixed(1)} s)`}{at}. Your taps drift from {fmt(fb.base_ms, 0)} ms off to about{" "}
        {fmt((fb.base_ms ?? 0) + (fb.growth_ms ?? 0), 0)} ms by note {fb.last_note}. {late}
      </Answer>
    );
  return (
    <Answer lead={`Your precision holds ${fb.comfort_notes ? `up to ${fb.comfort_notes} notes` : "through long streams"}`}>
      {at}. {late}
    </Answer>
  );
}

function SpeedAnswer({ fb }: { fb: Schemas["FallBehind"] }) {
  const worst = fb.by_speed_groups.find((g) => g.group === fb.worst_speed);
  if (!fb.worst_speed) return <Answer lead="Your stamina holds at every speed.">No speed gives in clearly more than the others.</Answer>;
  return (
    <Answer lead={`Your stamina gives in most at ${groupWords(fb.worst_speed)}.`}>
      {worst && `By note ${worst.notes} your error grows from ${worst.first.toFixed(0)}% to ${worst.last.toFixed(0)}% of the time between notes. `}
      Practise long streams at that speed.
    </Answer>
  );
}

/** The tempo kept for each length of time (from the Overview's data; nothing until it is there). */
function TempoKept() {
  const kept = useOverview().data?.stamina ?? [];
  if (!kept.length) return null;
  return (
    <p className="tapping__small">
      How long you keep a high tempo while still pressing at least 90% of the notes:{" "}
      {kept.map((s) => `${span(s.seconds)}: ${fmt(s.bpm, 0)} BPM (typical ${fmt(s.typical, 0)})`).join(", ")}.
    </p>
  );
}

function LengthsCard({ fb }: { fb: Schemas["FallBehind"] }) {
  const practice = fb.practice_notes;
  return (
    <section className="card tapping__lengths">
      <SectionHead title="Stream lengths to practise" hint="Practice opens with both lists ready: comfortable lengths as the warm-up, stamina lengths as the focus." />
      {!fb.available ? (
        <EmptyState title="Comes with long streams">Once there are streams of 16+ notes, this shows how long you can stream and which lengths to practise.</EmptyState>
      ) : (
        <>
          {fb.comfort_notes && <Length label="Comfortable" value={`Up to ${fb.comfort_notes} notes`}>Warm up with these.</Length>}
          {practice && (
            <Length label="Stamina practice" value={`${practice[0]} to ${practice[1]} notes`}>
              {fb.start_note ? "Your stamina starts to give in there." : "Your stamina isn't tested there yet."} Play them a little below your top speed, and make them longer step by step.
            </Length>
          )}
          {!fb.comfort_notes && !practice && <p className="tapping__text">These replays don't show yet how long you can stream comfortably.</p>}
          <p className="tapping__practise">
            <PractiseLink practise={streamLengths(practice)}>Practise stamina</PractiseLink>
          </p>
        </>
      )}
    </section>
  );
}

function Length({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  return (
    <div className="tapping__length">
      <h3>{label}</h3>
      <p>{value}</p>
      <p>{children}</p>
    </div>
  );
}
