import { type CSSProperties, useCallback, useMemo, useState } from "react";

import type { Schemas } from "../api/client";
import { useSlidersReading } from "../api/queries";
import { Chart } from "../charts/Chart";
import { judgedBars, judgedLabel } from "../charts/judged";
import type { ChartTheme } from "../charts/palette";
import { MissLegend } from "../components/MissLegend";
import { SliderMissesCard } from "../components/SliderMisses";
import { fmt, int, pct } from "../lib/format";
import { approachRates, sliderStretch } from "../lib/practise";
import { lengthWords, missed, speedWords, total, type WeakSliders, weakSliders } from "../lib/sliderMisses";
import { judge, share, weakest } from "../lib/verdict";
import {
  BigAnswer, Button, ChartPanel, DataTable, EmptyState, Hint, IconChevronRight, Numbers, Page, PractiseLink, QueryView, SectionHead, SideNumber, Stat,
} from "../shared";

type Page_ = Schemas["SlidersReadingPage"];

/** Why a slider broke: its name, how a sentence says it ("because …"), what to do about it. */
const BREAKS: Record<string, { name: string; because: string; fix: string }> = {
  released: {
    name: "Released the key too early",
    because: "you let go too early",
    fix: "You let go before the end. Hold until the slider end, on short fast sliders too.",
  },
  follow: {
    name: "Left the follow circle",
    because: "your cursor leaves the ball",
    fix: "Your cursor got off the ball, usually on fast or curved sliders. Keep it on the ball the whole way, and don't cut corners or leave early.",
  },
  key_swap: {
    name: "Switched keys",
    because: "you switch keys",
    fix: "You pressed the other key in the middle of a slider. Keep holding the same key until it ends.",
  },
};

/** Which sliders and which approach rates do I miss? */
export default function SlidersReadingPage() {
  const q = useSlidersReading();
  return (
    <Page title="Sliders & Reading">
      <QueryView query={q}>
        {(d) => (
          <div className="sliders-page">
            <Answer d={d} />
            <Breaks breaks={d.breaks} />
            <ByApproachRate d={d} />
            <SliderMissesCard misses={d.slider_misses} />
          </div>
        )}
      </QueryView>
    </Page>
  );
}

/** The sliders that cost the most misses, and how the sliders go as a whole. */
function Answer({ d }: { d: Page_ }) {
  const k = d.kpis;
  const m = d.slider_misses;
  const all = m && total(m);
  const average = all?.n ? missed(all) / all.n : null;
  const [worst] = useMemo(() => (m ? weakSliders(m) : []), [m]);
  return (
    <section className="card sliders-answer">
      <SectionHead title="Your sliders and reading" hint="From all your analysed replays." />
      <BigAnswer
        value={worst ? share(worst.rate) : share(average ?? k.head_miss_rate)}
        tone={worst && "bad"}
        words={worst && m ? `of ${kind(worst, m)} missed` : average === null ? "of slider heads missed" : "of your sliders missed"}
        note={
          !m && "It takes 100 sliders to find the ones you miss most."
        }
      >
        <SideNumber value={pct(k.head_miss_rate)} label="Slider heads" note="Missed" />
        <SideNumber value={pct(k.end_miss_rate)} label="Slider ends" note="Missed" />
        <SideNumber value={pct(k.break_rate)} label="Slider breaks" note="Of all sliders" hint="You hit the start of the slider, but lost it before the end." />
        <SideNumber value={int(all ? all.n : k.sliders)} label="Sliders" note="Played" />
      </BigAnswer>
    </section>
  );
}

/** "fast sliders", "long sliders", …: the kind Practice makes a playlist of; a stretch in the middle by its numbers:
 * "sliders at speed 7 to 8". */
function kind(w: WeakSliders, m: Schemas["SliderMisses"]): string {
  const named = sliderStretch(w.by, w.from, w.to).focus?.split(":")[1];
  if (named) return `${named} sliders`;
  return w.by === "speed" ? `sliders at speed ${speedWords(w.from, w.to, m.speed_top)}` : `sliders ${lengthWords(w.from, w.to, m.length_top)}`;
}

function Breaks({ breaks }: { breaks: Schemas["BreakShare"][] }) {
  const reasons = [...breaks].sort((a, b) => b.share - a.share);
  const top = reasons[0];
  const because = top && (BREAKS[top.reason]?.because ?? top.reason);
  return (
    <section className="card slider-breaks">
      <SectionHead title="Why your sliders break" hint="What happened when you hit a slider but lost it before the end." />
      {!top ? (
        <p className="sliders-text"><span>No slider breaks in these replays.</span></p>
      ) : (
        <>
          <p className="sliders-text">
            <span>{top.share > 0.5 ? `Most of your sliders break because ${because}.` : `Your sliders break most often because ${because}.`}</span>
          </p>
          <ChartPanel className="slider-breaks__panel">
            <ul>
              {reasons.map((b) => {
                const { name, fix } = BREAKS[b.reason] ?? { name: b.reason, fix: "" };
                const width = { "--at": `${b.share * 100}%` } as CSSProperties;
                return (
                  <li key={b.reason}>
                    <p className="slider-breaks__name"><b>{pct(b.share, 0)}</b> <span>{name}</span></p>
                    <div className="slider-breaks__bar"><i style={width} /></div>
                    <p className="slider-breaks__fix">{fix}</p>
                  </li>
                );
              })}
            </ul>
          </ChartPanel>
        </>
      )}
    </section>
  );
}

function ByApproachRate({ d }: { d: Page_ }) {
  const r = d.reading;
  const groups = useMemo(() => judge(d.ar_misses.map((x) => ({ label: `AR ${Number(x.ar)}`, rate: x.miss_rate, n: x.objects }))), [d.ar_misses]);
  const build = useCallback(
    (t: ChartTheme) => judgedBars({ groups, unit: "notes", axisName: "AR (approach rate), with mods", describe: (l) => `Notes at ${l}` }, t),
    [groups],
  );
  const bad = weakest(groups);
  return (
    <section className="card by-ar">
      <SectionHead
        title="By approach rate"
        hint="How often you miss at each approach rate, with mods. A bar clearly above your average means you read that AR worse."
        actions={bad.length > 0 && <PractiseLink practise={approachRates(bad.map((g) => g.label))} />}
      />
      <Numbers>
        <Stat label="Missed, dense" value={pct(r.dense_miss_rate)}
          hint={`How often you miss where many notes are on screen at once.${r.dense_threshold === null ? "" : ` Many means ${fmt(r.dense_threshold, 0)} or more.`}`} />
        <Stat label="Missed, sparse" value={pct(r.sparse_miss_rate)} hint="How often you miss where few notes are on screen." />
        <Stat label="After a miss" value={fmt(r.miss_after_miss_ratio, 1, "x")} hint="How much more often you miss right after another miss. About 2x is typical." />
        <Stat label="In the last 20%" value={pct(r.end_miss_share, 0)}
          hint={`Share of your misses that happen in the last fifth of a map.${r.end_object_share === null ? "" : ` It holds ${pct(r.end_object_share, 0)} of the notes.`}`} />
      </Numbers>
      {!groups.length ? (
        <EmptyState title="Not enough notes yet" />
      ) : (
        <>
          <ChartPanel className="by-ar__panel">
            <Chart build={build} height={326} label={judgedLabel("Missed by approach rate", groups)} />
          </ChartPanel>
          <div className="by-ar__more">
            <MissLegend groups={groups} unit="notes" />
            {d.hits_by_ar.length > 0 && <HitsPerAr hits={d.hits_by_ar} />}
          </div>
        </>
      )}
    </section>
  );
}

/** The other results per approach rate, folded away. */
function HitsPerAr({ hits }: { hits: Schemas["HitsByAr"][] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="ar-hits">
      <Button aria-expanded={open} onClick={() => setOpen(!open)}>
        300s, 100s and 50s per AR <IconChevronRight />
      </Button>
      {open && (
        <DataTable
          label="Hit results per approach rate"
          rows={hits}
          rowKey={(x) => String(x.ar)}
          columns={[
            { key: "ar", header: "AR", cell: (x) => <Hint text={`${int(x.plays)} ${x.plays === 1 ? "play" : "plays"}`}>AR {x.ar}</Hint>, value: (x) => x.ar, strong: true },
            { key: "300", header: "300", cell: (x) => `${x.r300.toFixed(1)}%`, value: (x) => x.r300, align: "right" },
            { key: "100", header: "100", cell: (x) => `${x.r100.toFixed(1)}%`, value: (x) => x.r100, align: "right" },
            { key: "50", header: "50", cell: (x) => `${x.r50.toFixed(1)}%`, value: (x) => x.r50, align: "right" },
            { key: "miss", header: "Miss", cell: (x) => `${x.miss.toFixed(1)}%`, value: (x) => x.miss, align: "right" },
          ]}
        />
      )}
    </div>
  );
}
