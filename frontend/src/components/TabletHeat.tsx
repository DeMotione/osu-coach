/** The heat map of the Aim page (#199): the tablet, its area and the playfield in it, the playfield tinted where the
 * player misses. Without the area it is drawn on the screen. */
import { useEffect, useId, useMemo, useRef, useState } from "react";

import type { Schemas } from "../api/client";
import { chartTheme, heat } from "../charts/palette";
import { pct } from "../lib/format";
import { size, ticks, type Rect, type TabletView } from "../lib/tablet";
import { useTheme } from "../lib/theme";

const MAX_H = 420; // the drawing's height at most (px): a wide card draws the tablet smaller, centred
const TICK_W = { mm: 30, px: 40 }; // room for the ticks left of the frame: "150" mm, "1000" px
const TICK_H = 20; // and above it
const TICK_END = 12; // half the last tick's number, right of the frame
const PAD = 4;
const LABEL_W = 96; // the area's size is written in it when it is this wide (px); the Area tile says it anyway

/** The cells' colour is scaled to the hottest cells (the 95th percentile), so one stray cell doesn't wash the rest out. */
function hottest(rate: (number | null)[][]): number {
  const v = rate
    .flat()
    .filter((r): r is number => r !== null)
    .sort((a, b) => a - b);
  return v.length ? Math.max(v[Math.floor((v.length - 1) * 0.95)], 1e-6) : 1;
}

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
  const k = width > 0 ? Math.max(0, Math.min((width - tickW - right) / frame.w, (MAX_H - top - PAD) / frame.h)) : 0;
  const drawnW = frame.w * k;
  const height = Math.round(frame.h * k + top + PAD);
  // the frame and its ticks, centred
  const ox = (width - tickW - drawnW - right) / 2 + tickW - frame.x * k;
  const oy = top - frame.y * k;
  const px = (r: Rect) => ({ x: ox + r.x * k, y: oy + r.y * k, width: Math.max(0, r.w * k), height: Math.max(0, r.h * k) });
  const edgeX = ox + Math.min(surface.x, frame.x) * k; // the ticks' line: left of the frame, above it
  const edgeY = oy + Math.min(surface.y, frame.y) * k;
  const step = view.unit === "mm" ? 50 : 500;
  const top95 = data ? hottest(data.rate) : 1;
  const cellW = data ? (playfield.w * k) / data.cols : 0;
  const cellH = data ? (playfield.h * k) / data.rows : 0;
  const pf = px(playfield);

  return (
    <div className="tablet-heat">
      <div className="tablet-heat__drawing" ref={box} role="img" aria-label={`The ${what} you miss, on ${view.area ? "your tablet area" : "your screen"}`}>
        {k > 0 && (
          <svg className="tablet-heat__svg" width={width} height={height} aria-hidden="true">
            <defs>
              <clipPath id={`${ids}-pf`}>
                <rect {...pf} />
              </clipPath>
              <filter id={`${ids}-blur`} x="-10%" y="-10%" width="120%" height="120%">
                <feGaussianBlur stdDeviation={Math.min(cellW, cellH) * 0.45} />
              </filter>
            </defs>
            {ruled &&
              ticks(surface.w, step).map((v) => (
                <g key={`x${v}`} className="tablet-heat__tick">
                  <line x1={ox + v * k} x2={ox + v * k} y1={edgeY - 5} y2={edgeY} />
                  <text x={ox + v * k} y={edgeY - 8} textAnchor="middle">
                    {v}
                  </text>
                </g>
              ))}
            {ruled &&
              ticks(surface.h, step).map((v) => (
                <g key={`y${v}`} className="tablet-heat__tick">
                  <line x1={edgeX - 5} x2={edgeX} y1={oy + v * k} y2={oy + v * k} />
                  <text x={edgeX - 8} y={oy + v * k} textAnchor="end" dominantBaseline="middle">
                    {v}
                  </text>
                </g>
              ))}
            <rect className={view.tablet ? "tablet-heat__tablet" : "tablet-heat__surface"} {...px(surface)} />
            {area && <rect className="tablet-heat__area" {...px(area)} />}
            {data && (
              <g clipPath={`url(#${ids}-pf)`}>
                <g filter={`url(#${ids}-blur)`}>
                  {data.rate.map((row, r) =>
                    row.map((v, c) =>
                      v === null ? null : (
                        <rect key={`${r}-${c}`} x={pf.x + c * cellW} y={pf.y + r * cellH} width={cellW + 0.5} height={cellH + 0.5} fill={heat(v / top95, theme)}>
                          <title>{`${pct(v, 0)} missed here`}</title>
                        </rect>
                      ),
                    ),
                  )}
                </g>
              </g>
            )}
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
        <span>{pct(0, 0)}</span>
        <svg width="96" height="8">
          <defs>
            <linearGradient id={`${ids}-scale`}>
              <stop offset="0" stopColor={heat(0, theme)} />
              <stop offset="1" stopColor={heat(1, theme)} />
            </linearGradient>
          </defs>
          <rect width="96" height="8" rx="4" fill={`url(#${ids}-scale)`} />
        </svg>
        <span>{pct(top95, 0)}+ missed</span>
        {area && <span className="tablet-heat__key tablet-heat__key--area">area</span>}
        <span className="tablet-heat__key tablet-heat__key--playfield">playfield</span>
      </div>
    </div>
  );
}
