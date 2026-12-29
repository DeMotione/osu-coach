import { useCallback, useMemo, useState } from "react";

import type { Schemas } from "../api/client";
import { Chart } from "../charts/Chart";
import { judgedBars, judgedLabel, rateMax } from "../charts/judged";
import type { ChartTheme } from "../charts/palette";
import { cx } from "../lib/cx";
import { fmt, int } from "../lib/format";
import { sliderStretch } from "../lib/practise";
import {
  byLength, bySpeed, judgeSteps, lengthLabel, lengthWords, missed, speedLabel, speedWords, standing, type Step, total, type WeakSliders,
  weakSliders,
} from "../lib/sliderMisses";
import { share } from "../lib/verdict";
import { ChartPanel, EmptyState, PractiseLink, SectionHead, Toggle } from "../shared";
import { MissLegend } from "./MissLegend";

const HINT =
  "How often you miss a slider, by how long it is. Pick a ball speed to see only those sliders. Length is counted in circle widths, speed in circle widths per second.";

/** Slider misses by length, for every ball speed or the one picked, with the misses per speed on its tile (#142). */
export function SliderMissesCard({ misses }: { misses: Schemas["SliderMisses"] | null }) {
  const [speed, setSpeed] = useState<number | null>(null); // null = every speed
  const weak = useMemo(() => (misses ? weakSliders(misses) : []), [misses]);
  // the sliders of the weak length; the weak speed when no length stands out, or when it is the one picked
  const { average } = misses ? averageOf(misses) : { average: null };
  const pickedWeak = misses && speed !== null && standing(total(misses, speed), average) === "worse";
  const spot = weak.find((w) => w.by === "length") ?? weak[0];
  const practise = pickedWeak ? sliderStretch("speed", speed, speed) : spot ? sliderStretch(spot.by, spot.from, spot.to) : null;
  return (
    <section className="card slider-misses">
      <SectionHead title="Slider misses by length and speed" hint={HINT} actions={practise && <PractiseLink practise={practise} />} />
      {misses ? (
        <Body m={misses} speed={speed} onSpeed={setSpeed} weak={weak} />
      ) : (
        <EmptyState title="Not enough sliders yet">Needs 100+ sliders.</EmptyState>
      )}
    </section>
  );
}

function averageOf(m: Schemas["SliderMisses"]) {
  const all = total(m);
  return { all, average: all.n ? missed(all) / all.n : null };
}

function Body({ m, speed, onSpeed, weak }: {
  m: Schemas["SliderMisses"];
  speed: number | null;
  onSpeed: (speed: number | null) => void;
  weak: WeakSliders[];
}) {
  const { all, average } = useMemo(() => averageOf(m), [m]);
  const speeds = useMemo(() => judgeSteps(bySpeed(m), average, speedLabel(m.speed_top)), [m, average]);
  const lengths = useMemo(() => judgeSteps(byLength(m, speed), average, lengthLabel(m.length_top)), [m, speed, average]);
  const max = useMemo(() => sameScale(m, average), [m, average]);
  const heading = speed === null ? "All ball speeds" : `Ball speed ${speedWords(speed, speed, m.speed_top)}`;
  const build = useCallback(
    (t: ChartTheme) =>
      judgedBars(
        {
          groups: lengths,
          unit: "sliders",
          axisName: "Length",
          describe: (l) => `Sliders ${l} circle widths long`,
          count: (i) => (lengths[i].n ? `${int(missed(lengths[i]))} of ${int(lengths[i].n)}` : ""),
          detail: (i) => `${int(lengths[i].head)} missed at the head, ${int(lengths[i].broke)} broken later`,
          max: Math.max(max, rateMax(lengths.filter((l) => l.standing !== "few").map((l) => l.rate))),
          steps: 6,
          barMax: 110,
        },
        t,
      ),
    [lengths, max],
  );
  return (
    <>
      <div className="speed-picker">
        <p className="speed-picker__label">Ball speed, and your misses at that speed</p>
        <div className="speed-picker__tiles" role="group" aria-label="Ball speed">
          <SpeedTile label="All" pressed={speed === null} step={all} name={`All speeds: ${int(missed(all))} of ${int(all.n)} sliders missed`} onClick={() => onSpeed(null)} />
          {speeds.map((s) => (
            <SpeedTile
              key={s.step}
              label={s.label}
              pressed={speed === s.step}
              step={s}
              tone={s.standing}
              name={s.n ? `Speed ${s.label}: ${int(missed(s))} of ${int(s.n)} sliders missed (${share(s.rate)})` : `No sliders at speed ${s.label}`}
              onClick={() => onSpeed(s.step)}
            />
          ))}
        </div>
      </div>
      <ChartPanel className="slider-misses__panel" legend={<MissLegend groups={lengths} unit="sliders" />}>
        <h3>{heading}</h3>
        <Chart build={build} height={384} label={judgedLabel(`Missed sliders by length, ${heading.toLowerCase()}`, lengths)} />
      </ChartPanel>
      <p className="sliders-text" role="status">
        {speed === null ? <AllText weak={weak} m={m} /> : <SpeedText step={total(m, speed)} average={average} words={speedWords(speed, speed, m.speed_top)} />}
      </p>
    </>
  );
}

/** One scale for every speed, so that they compare: with room over the bars of all speeds together for a harder speed's.
 * A speed that needs still more gets it. A bar from a few sliders doesn't stretch it: it runs
 * off the top, its share at its foot. */
function sameScale(m: Schemas["SliderMisses"], average: number | null): number {
  const sure = judgeSteps(byLength(m), average, String).filter((s) => s.standing !== "few");
  return rateMax([average, ...sure.map((s) => (s.rate ?? 0) * 1.5)]);
}

function SpeedTile({ label, step, name, tone, pressed, onClick }: {
  label: string;
  step: Step;
  /** what the tile says in words, for a screen reader and on hover */
  name: string;
  tone?: string;
  pressed: boolean;
  onClick: () => void;
}) {
  return (
    <Toggle className={cx("speed-tile", tone && `speed-tile--${tone}`)} pressed={pressed} aria-label={name} title={name} disabled={!step.n} onClick={onClick}>
      <b>{label}</b>
      <span>{step.n ? int(missed(step)) : "–"}</span>
    </Toggle>
  );
}

const counted = (s: Step) => `${int(missed(s))} of ${int(s.n)}`;

/** Where in the slider they go wrong. */
function how(s: Step): string {
  if (Math.abs(s.broke - s.head) < 0.2 * missed(s)) return "Half are missed at the head and half are broken later, so hit the start and stay on the ball to the end.";
  return s.broke > s.head
    ? "Most are broken after you hit the head, so stay on the ball and hold the key to the end."
    : "Most are missed at the head, so hit the start of the slider.";
}

/** Every speed: the speeds and the lengths that are clearly worse, the costlier of the two first. */
function AllText({ weak, m }: { weak: WeakSliders[]; m: Schemas["SliderMisses"] }) {
  const [first, second] = weak;
  const which = (w: WeakSliders) => (w.by === "speed" ? `at speed ${speedWords(w.from, w.to, m.speed_top)}` : lengthWords(w.from, w.to, m.length_top));
  if (!first) return <><span>No slider length and no ball speed stands out.</span> You miss about equally often everywhere.</>;
  return (
    <>
      <span>Sliders {which(first)} are your weak spot</span>: you missed {counted(first)}.
      {second && ` Also sliders ${which(second)}: ${counted(second)}.`} {how(first)}
    </>
  );
}

/** The speed picked against your average over all sliders. */
function SpeedText({ step, average, words }: { step: Step; average: number | null; words: string }) {
  const s = standing(step, average);
  const rate = step.n ? missed(step) / step.n : null;
  return (
    <>
      <span>At ball speed {words} you missed {counted(step)} ({share(rate)})</span>
      {s === "few" ? ". Too few sliders to tell." : `, ${fmt(average && rate !== null ? rate / average : null, 1, "x")} your average.`}
      {s === "worse" && ` ${how(step)}`}
    </>
  );
}
