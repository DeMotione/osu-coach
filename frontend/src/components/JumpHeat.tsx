/** Overaim and underaim on the Aim page (#199), a map each: the start of every jump in the middle, each hexagon a
 * movement of that length in that direction, coloured where the player misses that way clearly more than usual. The
 * rings are how far the hand moves (the mouse, or the pen on the tablet) when the setup tells, else px of the screen. */
import { useEffect, useId, useMemo, useRef, useState } from "react";

import type { Schemas } from "../api/client";
import { chartTheme, hexTone } from "../charts/palette";
import { int, pct } from "../lib/format";
import { hexPath } from "../lib/hex";
import { jumpCells, jumpGrid, jumpHexSize, mainDirections, REACH } from "../lib/jumpMap";
import { mm, roundStep, type TabletView } from "../lib/tablet";
import { useTheme } from "../lib/theme";
import { listed } from "../lib/verdict";

const MAX_H = 380; // a map's height at most (px)
const PAD = 10; // room for the outer ring's number
const RINGS = 4; // at most
const GAP = 0.88; // a hexagon drawn this much of its cell, so the grid shows
const LEGEND = [0, 0.25, 0.5, 0.75, 1];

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
  const clip = `${useId().replace(/[^a-zA-Z0-9_-]/g, "")}-map`;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    setWidth(el.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // mm (or px) of the hand per osu!px: an area of another shape than the screen stretches the map, as it does the jumps
  const ux = view.playfield.w / 512;
  const uy = view.playfield.h / 384;
  const k = width > 0 ? Math.max(0, Math.min((width - 2 * PAD) / (2 * REACH * ux), (MAX_H - 2 * PAD) / (2 * REACH * uy))) : 0;
  const sx = ux * k;
  const sy = uy * k;
  const height = Math.round(2 * REACH * sy + 2 * PAD);
  const cx = width / 2;
  const cy = height / 2;
  const hex = jumpHexSize(Math.min(sx, sy));
  const grid = useMemo(() => jumpGrid(hex).map((h) => hexPath(h.x, h.y, hex * GAP)).join(""), [hex]);
  const cells = useMemo(() => jumpCells(way, hex), [way, hex]);
  const edge = REACH * Math.min(ux, uy);
  const step = roundStep(edge, RINGS);
  const rings = Array.from({ length: Math.floor(edge / step) }, (_, i) => (i + 1) * step);
  const most = mainDirections(way);

  return (
    <section className="jump-heat__way" aria-label={title}>
      <h3 className="section__title">{title}</h3>
      <p className="small">
        <strong>{int(way.misses)}</strong> misses landed {where}
        {misses > 0 && ` (${pct(way.misses / misses, 0)} of your missed jumps)`}.{" "}
        {most.length ? (
          <>
            Clearly more often on jumps moving <strong>{listed(most)}</strong>.
          </>
        ) : (
          "No movement stands out."
        )}
      </p>
      <div ref={box} className="jump-heat__drawing" role="img" aria-label={`The jumps you ${title.toLowerCase()}, by direction and length`}>
        {k > 0 && (
          <svg className="jump-heat__svg" width={width} height={height} aria-hidden="true">
            <defs>
              <clipPath id={clip}>
                <ellipse cx={cx} cy={cy} rx={REACH * sx} ry={REACH * sy} />
              </clipPath>
            </defs>
            <g clipPath={`url(#${clip})`}>
              <g transform={`translate(${cx - REACH * sx} ${cy - REACH * sy}) scale(${sx} ${sy})`}>
                <path d={grid} fill={hexTone(0, theme)} />
                {cells.map((c) => (
                  <path key={`${c.q},${c.r}`} className="jump-heat__hot" d={hexPath(c.x, c.y, hex * GAP)} fill={hexTone(c.heat, theme, tone)}>
                    <title>{`${c.misses} ${c.misses === 1 ? "miss" : "misses"} here, ${c.ratio.toFixed(1)}× your usual rate`}</title>
                  </path>
                ))}
              </g>
            </g>
            {rings.map((r) => (
              <g key={r} className="jump-heat__ring">
                <circle cx={cx} cy={cy} r={r * k} />
                <text x={cx} y={cy - r * k} textAnchor="middle" dominantBaseline="middle">
                  {mm(r)} {view.unit}
                </text>
              </g>
            ))}
            <circle className="jump-heat__start" cx={cx} cy={cy} r={4} />
          </svg>
        )}
      </div>
    </section>
  );
}

/** What the colours of the two maps mean, in one line under them. */
export function JumpHeatLegend() {
  const { dark } = useTheme();
  const theme = useMemo(() => chartTheme(dark), [dark]);
  return (
    <div className="jump-heat__legend" aria-hidden="true">
      <span>As usual</span>
      {(["pink", "blue"] as const).map((tone) => (
        <svg key={tone} width={LEGEND.length * 14} height="14">
          {LEGEND.map((h, i) => (
            <path key={h} d={hexPath(7 + i * 14, 7, 6.5)} fill={hexTone(h, theme, tone)} />
          ))}
        </svg>
      ))}
      <span>2.5x as often or more</span>
      <span className="jump-heat__key">Jump starts</span>
    </div>
  );
}
