/** The player's tablet drawn, the same everywhere: its edge (dashed when the tablet isn't known), the area in use in
 * pink with its width and height measured, and osu!'s playfield in it (dotted). A mouse player sees the screen. */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";

import { mm, type TabletView } from "../lib/tablet";
import { ChartPanel } from "../shared";
import { DRAWING, drawingLayout, type DrawingLayout } from "./tabletLayout";

/** ``label``: what the drawing shows, for a screen reader; ``legend``: under it; ``children``: drawn into the playfield
 * (cut off at its edge), once the drawing's size is known; ``over``: over the whole drawing (the replay's pen, a canvas
 * as large as it: the drawing is centred in it, see ``drawingOnBox``); ``className``: the panel's; ``close``: the playfield
 * alone, as large as fits, without the tablet and the area around it (#214). */
export function TabletDrawing({ view, label, legend, children, over, className, close = false }: {
  view: TabletView;
  label: string;
  legend?: ReactNode;
  children?: (layout: DrawingLayout) => ReactNode;
  over?: ReactNode;
  className?: string;
  close?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const clip = `pf-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    setWidth(el.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const l = useMemo(() => drawingLayout(view, width, close), [view, width, close]);
  const { surface: s, area: a, playfield: pf, measure: m, text } = l;
  const area = view.area;
  const sized = area && `${mm(area.w)} × ${mm(area.h)}`;
  const down = area && `${mm(area.h)} mm`;
  const across = area && `${mm(area.w)} mm`;
  const wide = (words: string) => words.length * text * 0.6; // about as wide as the words are
  // the line that measures the width leaves out its number in the middle (an area narrower than the number: no line)
  const beside = a && across ? (a.width - wide(across)) / 2 - 12 : 0;
  const ruler = a && m && beside > 0 ? `M${a.x} ${m.across}h${beside}M${a.x + a.width} ${m.across}h${-beside}` : "";
  return (
    <ChartPanel className={className ? `drawing ${className}` : "drawing"} legend={legend}>
      <div className="tablet-drawing" ref={box} role="img" aria-label={label}>
        <svg viewBox={`0 0 ${DRAWING.w} ${DRAWING.h}`} aria-hidden="true" fontSize={text}>
          {!close && <rect className={area && !view.tablet ? "tablet-drawing__edge tablet-drawing__edge--unknown" : "tablet-drawing__edge"} {...s} rx={10} />}
          {a && m && area && (
            <>
              <rect className="tablet-drawing__area tablet-area__area" {...a} />
              {sized && (pf.y - a.y > text + 14 || pf.x - a.x > wide(sized) + 20) && a.width > wide(sized) + 32 && (
                <text className="tablet-drawing__size" x={a.x + 16} y={a.y + 9 + text}>
                  {sized}
                </text>
              )}
              <path
                className="tablet-drawing__lead"
                d={`M${a.x} ${a.y + a.height}V${m.across - 15}M${a.x + a.width} ${a.y + a.height}V${m.across - 15}M${a.x + a.width} ${a.y}H${m.down}M${a.x + a.width} ${a.y + a.height}H${m.down}`}
              />
              <path
                className="tablet-drawing__measure"
                d={`${ruler}M${a.x} ${m.across - 10}v20M${a.x + a.width} ${m.across - 10}v20M${m.down} ${a.y}V${a.y + a.height}M${m.down - 10} ${a.y}h20M${m.down - 10} ${a.y + a.height}h20`}
              />
              {across && (
                <text className="tablet-drawing__number" x={a.x + a.width / 2} y={m.across + text * 0.35} textAnchor="middle">
                  {across}
                </text>
              )}
              <text className="tablet-drawing__number" x={m.down + 16} y={a.y + a.height / 2 + text * 0.35}>
                {down}
              </text>
            </>
          )}
          <rect className="tablet-drawing__ground" {...pf} />
          {width > 0 && children && (
            <>
              <defs>
                <clipPath id={clip}>
                  <rect {...pf} />
                </clipPath>
              </defs>
              <g clipPath={`url(#${clip})`}>{children(l)}</g>
            </>
          )}
          <rect className="tablet-drawing__playfield" {...pf} />
        </svg>
        {over}
      </div>
    </ChartPanel>
  );
}
