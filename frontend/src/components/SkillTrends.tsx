import { type CSSProperties, useMemo } from "react";

import { cx } from "../lib/cx";
import { PRACTISABLE, type PractiseSkill } from "../lib/practise";
import { lineParts, type Period, periodTicks, startLabel } from "../lib/progressTime";
import { meaningful, type Trend } from "../lib/skillTrends";
import { ChartPanel, IconStar, PractiseLink } from "../shared";
import { Change } from "./Change";

/** A row's drawing: as wide as 1000 and as high as 52, stretched to the row. */
const [W, H] = [1000, 52];
const EDGE = 15; // left and right of the first and the last dot
/** One star (or 20 points) is this high, unless a skill moved so much that its line wouldn't fit the row. */
const STAR_HEIGHT = 13;
const POINTS_A_STAR = 20;
const ROOM = 28;

/** Every skill over time, a row each, on the same timeline and the same scale: a star is as high in every row. The rows
 * are buttons that choose the skill; the chosen one is bright and can be practised. */
export function SkillTrends({ trends, period, inStars, chosen, onChoose, label, today }: {
  trends: Trend[];
  period: Period;
  inStars: boolean;
  chosen: string | undefined;
  onChoose: (key: string) => void;
  label: string;
  today: Date;
}) {
  const { x, high, ticks, first } = useMemo(() => {
    const times = trends.flatMap((t) => t.points.map((p) => p[0]));
    const [t0, t1] = [Math.min(...times), Math.max(...times)];
    const spread = Math.max(...trends.map((t) => { const v = valuesOf(t); return Math.max(...v) - Math.min(...v); }));
    const one = inStars ? STAR_HEIGHT : STAR_HEIGHT / POINTS_A_STAR;
    return {
      x: (t: number) => (t1 > t0 ? EDGE + ((t - t0) / (t1 - t0)) * (W - 2 * EDGE) : W / 2),
      high: spread > 0 ? Math.min(one, ROOM / spread) : one,
      ticks: periodTicks(t0, t1, period, 10),
      first: startLabel(new Date(t0), period, today),
    };
  }, [trends, period, inStars, today]);
  const at = (t: number) => ({ "--at": `${x(t) / 10}%` }) as CSSProperties;
  return (
    <ChartPanel className="skill-trends">
      <div role="group" aria-label={label}>
        <div className="skill-trends__line skill-trends__line--top" aria-hidden="true">
          <span className="skill-trends__now">Now</span>
          <span className="skill-trends__since">Since {first}</span>
        </div>
        <div className="skill-trends__rows">
          <div className="skill-trends__line skill-trends__grid" aria-hidden="true">
            <div className="skill-trends__track">{ticks.map((t) => <i key={t} style={at(t)} />)}</div>
          </div>
          {trends.map((t) => (
            <TrendRow key={t.key} trend={t} inStars={inStars} x={x} high={high} pressed={t.key === chosen} onClick={() => onChoose(t.key)}
              since={startLabel(new Date(t.points[0][0]), period, today)} />
          ))}
        </div>
        <div className="skill-trends__line skill-trends__line--axis" aria-hidden="true">
          <div className="skill-trends__track">
            {ticks.map((t, i) => <span key={t} className={tickClass(ticks.length - 1 - i)} style={at(t)}>{startLabel(new Date(t), period, today)}</span>)}
          </div>
        </div>
      </div>
    </ChartPanel>
  );
}

const valuesOf = (t: Trend) => t.points.flatMap((p) => (p[1] === null ? [] : [p[1]]));

/** Which dates go first when there is little room: ``n`` steps before the last one. */
const tickClass = (n: number) => cx("skill-trends__tick", n % 2 !== 0 && "skill-trends__tick--second", n % 5 !== 0 && "skill-trends__tick--fifth", n % 10 !== 0 && "skill-trends__tick--tenth");

function TrendRow({ trend: t, inStars, x, high, pressed, onClick, since }: {
  trend: Trend;
  inStars: boolean;
  x: (time: number) => number;
  /** how high one star (or point) is */
  high: number;
  pressed: boolean;
  onClick: () => void;
  /** its first date: a skill can start later than the others */
  since: string;
}) {
  const values = valuesOf(t);
  const middle = (Math.max(...values) + Math.min(...values)) / 2;
  const at = ([time, v]: [number, number]) => `${x(time).toFixed(1)} ${(H / 2 - (v - middle) * high).toFixed(1)}`;
  const path = (parts: [[number, number], [number, number]][]) => parts.map(([a, b]) => `M${at(a)}L${at(b)}`).join("");
  const { solid, dashed } = lineParts(t.points);
  const digits = inStars ? 1 : 0;
  const moved = meaningful(t.change, inStars);
  return (
    <div className={cx("skill-trend", pressed && "skill-trend--chosen", moved && (t.change! > 0 ? "skill-trend--up" : "skill-trend--down"))}>
      <button type="button" className="skill-trends__line skill-trend__pick" aria-pressed={pressed} onClick={onClick}>
        <span className="skill-trend__name">{t.label}</span>
        <svg className="skill-trend__line" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <path className="skill-trend__dashed" d={path(dashed)} />
          <path className="skill-trend__solid" d={path(solid)} />
          <path className="skill-trend__dots" d={t.points.flatMap((p) => (p[1] === null ? [] : [`M${at(p as [number, number])}h.01`])).join("")} />
        </svg>
        <span className="skill-trend__value">{t.last?.toFixed(digits)}{inStars ? <><IconStar /><span className="visually-hidden"> stars, </span></> : <span className="visually-hidden"> points, </span>}</span>
        <span className="skill-trend__change" title={t.change === null ? undefined : `Since ${since}`}>
          {t.change === null ? (
            <><span aria-hidden="true">–</span><span className="visually-hidden">no change to show yet</span></>
          ) : (
            <><Change value={t.change} text={Math.abs(t.change).toFixed(digits)} small={!moved} /><span className="visually-hidden"> since {since}</span></>
          )}
        </span>
      </button>
      <span className="skill-trend__do">
        {pressed && PRACTISABLE.has(t.key) && (
          <PractiseLink practise={{ skill: t.key as PractiseSkill }}>
            <span className="skill-trend__words">Practise this<span className="visually-hidden">: {t.label}</span></span>
          </PractiseLink>
        )}
      </span>
    </div>
  );
}
