import { useCallback, useMemo, useState } from "react";

import type { Schemas } from "../api/client";
import { Chart } from "../charts/Chart";
import { judgedBars, judgedLabel, rateMax } from "../charts/judged";
import type { ChartTheme } from "../charts/palette";
import { cx } from "../lib/cx";
import { int } from "../lib/format";
import { sliderStretch } from "../lib/practise";
import {
  byLength, bySpeed, judgeSteps, lengthLabel, missed, speedLabel, speedWords, standing, type Step, total, weakSliders,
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
        <Body m={misses} speed={speed} onSpeed={setSpeed} />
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

function Body({ m, speed, onSpeed }: {
  m: Schemas["SliderMisses"];
  speed: number | null;
  onSpeed: (speed: number | null) => void;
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
