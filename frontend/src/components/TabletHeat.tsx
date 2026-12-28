/** The map of the Aim page (#199): the tablet, its area and the playfield in it, the playfield a grid of small
 * hexagons, grey, and pink where the player misses clearly more than usual (the pinker, the more). Without the area it
 * is drawn on the screen. The hexagons only draw it: each miss was measured at its own position. */
import { useEffect, useId, useMemo, useRef, useState } from "react";

import type { Schemas } from "../api/client";
import { chartTheme, hexTone } from "../charts/palette";
import { hexCells, hexGrid, hexPath, hexSize } from "../lib/hex";
import { layout, onDrawing, size, ticks, type Rect, type TabletView } from "../lib/tablet";
import { useTheme } from "../lib/theme";

const MAX_H = 420; // the drawing's height at most (px): a wide card draws the tablet smaller, centred
const TICK_W = { mm: 30, px: 40 }; // room for the ticks left of the frame: "150" mm, "1000" px
const TICK_H = 20; // and above it
const TICK_END = 12; // half the last tick's number, right of the frame
const PAD = 4;
const LABEL_W = 96; // the area's size is written in it when it is this wide (px); the Area tile says it anyway
const GAP = 0.86; // a hexagon drawn this much of its cell, so the grid shows
const LEGEND = [0, 0.25, 0.5, 0.75, 1]; // the heats of the legend's hexagons

/** "1 miss here, 2.4× your usual rate" */
const said = (misses: number, ratio: number) => `${misses} ${misses === 1 ? "miss" : "misses"} here, ${ratio.toFixed(1)}× your usual rate`;

/** ``what``: what the heat counts ("notes", "slider ends"). */
export function TabletHeat({ view, data, what }: { view: TabletView; data?: Schemas["AimHeat"]; what: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const { dark } = useTheme();
  const theme = useMemo(() => chartTheme(dark), [dark]);
  const ids = useId().replace(/[^a-zA-Z0-9_-]/g, "");

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    setWidth(el.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { frame, surface, area, playfield } = view;
  // ticks from the tablet's (or the screen's) top-left corner; none on a plain surface
  const ruled = view.tablet || view.unit === "px";
  const tickW = ruled ? TICK_W[view.unit] : PAD;
  const top = ruled ? TICK_H : PAD;
  const right = ruled ? TICK_END : PAD;
  const l = layout(frame, width, MAX_H, { left: tickW, top, right, bottom: PAD });
  const { k, ox, oy, height } = l;
  const px = (r: Rect) => onDrawing(l, r);
  const edgeX = ox + Math.min(surface.x, frame.x) * k; // the ticks' line: left of the frame, above it
  const edgeY = oy + Math.min(surface.y, frame.y) * k;
  const step = view.unit === "mm" ? 50 : 500;
  const pf = px(playfield);
  const hex = hexSize(Math.min(pf.width / 512, pf.height / 384)); // small cells, but big enough to see
  const grid = useMemo(() => hexGrid(512, 384, hex).map((h) => hexPath(h.x, h.y, hex * GAP)).join(""), [hex]);
  const cells = useMemo(() => (data ? hexCells(data.x, data.y, data.heat, data.ratio, hex) : []), [data, hex]);
  // the playfield's osu!px on the drawing (an area of another shape than the screen stretches it, as on the tablet)
  const toPlayfield = `translate(${pf.x} ${pf.y}) scale(${pf.width / 512} ${pf.height / 384})`;

  return (
    <div className="tablet-heat">
      <div className="tablet-heat__drawing" ref={box} role="img" aria-label={`The ${what} you miss, on ${view.area ? "your tablet area" : "your screen"}`}>
        {k > 0 && (
          <svg className="tablet-heat__svg" width={width} height={height} aria-hidden="true">
            <defs>
              <clipPath id={`${ids}-pf`}>
                <rect {...pf} />
              </clipPath>
            </defs>
            {ruled &&
              ticks(surface.w, step).map((v) => (
                <g key={`x${v}`} className="tablet-heat__tick">
                  <line x1={ox + v * k} x2={ox + v * k} y1={edgeY - 5} y2={edgeY} />
                  {v > 0 && (
                    <text x={ox + v * k} y={edgeY - 8} textAnchor="middle">
                      {v}
                    </text>
                  )}
                </g>
              ))}
            {ruled &&
              ticks(surface.h, step).map((v) => (
                <g key={`y${v}`} className="tablet-heat__tick">
                  <line x1={edgeX - 5} x2={edgeX} y1={oy + v * k} y2={oy + v * k} />
                  {v > 0 && (
                    <text x={edgeX - 8} y={oy + v * k} textAnchor="end" dominantBaseline="middle">
                      {v}
                    </text>
                  )}
                </g>
              ))}
            {ruled && (
              // one 0 for both rulers, at the corner: on the row of the top numbers, in the column of the left ones
              <text className="tablet-heat__origin" x={edgeX - 8} y={edgeY - 8} textAnchor="end">
                0
              </text>
            )}
            <rect className={view.tablet ? "tablet-heat__tablet" : "tablet-heat__surface"} {...px(surface)} />
            {area && <rect className="tablet-heat__area" {...px(area)} />}
            <rect className="tablet-heat__ground" {...pf} />
            <g clipPath={`url(#${ids}-pf)`}>
              <g transform={toPlayfield}>
                <path d={grid} fill={hexTone(0, theme)} />
                {cells.map((c) => (
                  <path key={`${c.q},${c.r}`} className="tablet-heat__hot" d={hexPath(c.x, c.y, hex * GAP)} fill={hexTone(c.heat, theme)}>
                    <title>{said(c.misses, c.ratio)}</title>
                  </path>
                ))}
              </g>
            </g>
            <rect className="tablet-heat__playfield" {...pf} />
            {area && area.w * k >= LABEL_W && (
              <text className="tablet-heat__label" x={ox + area.x * k + 6} y={oy + area.y * k + 6} dominantBaseline="hanging">
                {size(area.w, area.h)} mm
              </text>
            )}
          </svg>
        )}
      </div>
      <div className="tablet-heat__legend" aria-hidden="true">
        <span>as usual</span>
        <svg width={LEGEND.length * 14} height="14">
          {LEGEND.map((h, i) => (
            <path key={h} d={hexPath(7 + i * 14, 7, 6.5)} fill={hexTone(h, theme)} />
          ))}
        </svg>
        <span>2.5× as often or more</span>
        {area && <span className="tablet-heat__key tablet-heat__key--area">area</span>}
        <span className="tablet-heat__key tablet-heat__key--playfield">playfield</span>
      </div>
    </div>
  );
}
