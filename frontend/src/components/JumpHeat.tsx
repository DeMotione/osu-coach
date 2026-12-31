/** Overaim and underaim on the Aim page (#199), a map each: the circle to click in the middle, a dot where each missed
 * click landed around it, and the side coloured where the player misses that way clearly more than usual (#215). The
 * line under it says how large the circle is for the hand (the mouse, or the pen) when the setup tells, else in px. */
import { useEffect, useMemo, useRef, useState } from "react";

import type { Schemas } from "../api/client";
import { chartTheme, hexTone } from "../charts/palette";
import { int, pct } from "../lib/format";
import { landedAt, mainDirections, REACH, sidePath } from "../lib/jumpMap";
import type { TabletView } from "../lib/tablet";
import { useTheme } from "../lib/theme";
import { listed } from "../lib/verdict";

const MAX = 380; // a map's size at most (px)
const PAD = 2; // room for the edge's line
const DOT = 3; // a click's radius (px)
const CIRCLE = 73; // osu!px across at CS 4, the usual size

type Way = Schemas["AimedWrong"];
type Tone = "pink" | "blue";

/** ``view``: how the player's hand moves; ``data``: both ways. */
export function JumpHeat({ view, data }: { view: TabletView; data: Schemas["AimOverUnder"] }) {
  return (
    <div className="jump-heat">
      <JumpMap title="Overaim" where="past the note" way={data.over} misses={data.misses} view={view} tone="pink" />
      <JumpMap title="Underaim" where="short of the note" way={data.under} misses={data.misses} view={view} tone="blue" />
    </div>
  );
}

function JumpMap({ title, where, way, misses, view, tone }: { title: string; where: string; way: Way; misses: number; view: TabletView; tone: Tone }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const { dark } = useTheme();
  const theme = useMemo(() => chartTheme(dark), [dark]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    setWidth(el.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const size = Math.min(width, MAX);
  const k = Math.max(0, size / 2 - PAD) / REACH; // px per circle radius
  const most = useMemo(() => mainDirections(way), [way]);
  const clicks = useMemo(() => (way.landed_x ?? []).map((x, i) => landedAt(x, way.landed_y?.[i] ?? 0)), [way]);
  const color = hexTone(1, theme, tone);

  return (
    <section className="jump-heat__way" aria-label={title}>
      <h3 className="section__title">{title}</h3>
      <p className="small">
        <strong>{int(way.misses)}</strong> misses landed {where}
        {misses > 0 && ` (${pct(way.misses / misses, 0)} of your missed jumps)`}.{" "}
        {most.length ? (
          <>
            Clearly more often on jumps moving <strong>{listed(most.map((d) => d.name))}</strong>: the coloured {most.length > 1 ? "sides" : "side"}.
          </>
        ) : (
          "No movement stands out."
        )}
      </p>
      <div ref={box} className="jump-heat__drawing" role="img" aria-label={`Where the jumps you ${title.toLowerCase()} land around the circle`}>
        {k > 0 && (
          <svg className="jump-heat__svg" width={size} height={size} aria-hidden="true">
            <g transform={`translate(${size / 2} ${size / 2})`}>
              <circle className="jump-heat__around" r={REACH * k} />
              <g transform={`scale(${k})`}>
                {most.map((d) => (
                  // a jump missed short of the note lands on the side it came from
                  <path key={d.name} className="jump-heat__hot" d={sidePath(tone === "pink" ? d.turn : d.turn + 4)} fill={color} fillOpacity={0.15 + 0.3 * d.heat}>
                    <title>{`Jumps moving ${d.name}: up to ${d.ratio.toFixed(1)}× your usual rate`}</title>
                  </path>
                ))}
              </g>
              <circle className="jump-heat__circle" r={k} />
              {clicks.map((c, i) => (
                <circle key={i} className="jump-heat__click" cx={c.x * k} cy={c.y * k} r={DOT} fill={color} />
              ))}
            </g>
          </svg>
        )}
      </div>
      <CircleSize view={view} />
    </section>
  );
}

/** How large the circle is for the hand: a tablet area of another shape than the screen makes it wider than high, or
 * higher than wide. */
function CircleSize({ view: { playfield, unit } }: { view: TabletView }) {
  const wide = Math.round((CIRCLE * playfield.w) / 512);
  const high = Math.round((CIRCLE * playfield.h) / 384);
  return (
    <p className="small jump-heat__size">
      A CS 4 circle {unit === "mm" ? "for your hand" : "on your screen"}: <strong>{`${wide} ${unit}`}</strong> wide
      {wide !== high && (
        <>
          , <strong>{`${high} ${unit}`}</strong> high
        </>
      )}
    </p>
  );
}

/** What the two maps are drawn with, in one line under them. */
export function JumpHeatLegend() {
  const { dark } = useTheme();
  const theme = useMemo(() => chartTheme(dark), [dark]);
  const tones = (["pink", "blue"] as const).map((tone) => hexTone(1, theme, tone));
  return (
    <div className="jump-heat__legend" aria-hidden="true">
      <span className="jump-heat__key">
        <svg width="14" height="14"><circle className="jump-heat__circle" cx="7" cy="7" r="5.5" /></svg>
        The circle
      </span>
      <span className="jump-heat__key">
        <svg width="18" height="14">{tones.map((c, i) => <circle key={c} cx={4 + i * 10} cy="7" r={DOT + 0.5} fill={c} />)}</svg>
        Missed click
      </span>
      <span className="jump-heat__key">
        <svg width="28" height="14">{tones.map((c, i) => <rect key={c} x={i * 14} width="14" height="14" fill={c} fillOpacity="0.4" />)}</svg>
        Clearly more often than usual
      </span>
    </div>
  );
}
