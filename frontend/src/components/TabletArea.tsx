/** The left card of the replay player (#199): the player's tablet with its rulers, the active area and the area in
 * use, measured, the pen moving in it while the replay plays (a canvas over the drawing, drawn by the player), and
 * the area's numbers above it. A mouse player sees the screen and the cursor on it. */
import { memo, useEffect, useRef, useState, type Ref } from "react";

import { NONE, pct } from "../lib/format";
import { mm, onDrawing, ratio, tabletOf, ticks, type Rect, type TabletView } from "../lib/tablet";
import { Card, EmptyState, IconPen } from "../shared";
import { Fact, Facts } from "./Facts";
import { tabletDrawing, type TabletDrawing } from "./replayTablet";

const MINOR_MM = 10; // the rulers' ticks, and the dots of the active area
const MAJOR_MM = 50; // numbered ticks
const BRACKET_MM = 5; // the active area's corners
const LABEL_W = 100; // the area's size is written in it when it is this wide (px)

const HINT =
  "Your tablet as it is set in Gear: the active area (dashed), the area you play on (pink) and, while the replay plays, where your pen goes in it. A mouse player sees the screen and the cursor.";

/** ``view``: the player's tablet and area (null: not set up yet); ``pen``: the canvas the player draws the pen on;
 * ``note``: what the drawing assumes for want of a setting.
 * Memoised: the player updates several times a second while it plays, and nothing here changes then. */
export const TabletAreaCard = memo(function TabletAreaCard({ view, pen, note }: { view: TabletView | null; pen?: Ref<HTMLCanvasElement>; note?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [[width, height], setSize] = useState([0, 0]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setSize((s) => (s[0] === el.clientWidth && s[1] === el.clientHeight ? s : [el.clientWidth, el.clientHeight]));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [view]);

  const onTablet = !!view?.area;
  return (
    <Card className="tablet-area" title={view && !onTablet ? "Your screen" : "Tablet area"} hint={HINT}>
      {view ? (
        <>
          <Numbers view={view} />
          <div className="tablet-area__drawing chart-panel chart-panel--dark" ref={box}>
            {width > 0 && <Drawing view={view} d={tabletDrawing(view, width, height)} width={width} />}
            {pen && (
              <canvas ref={pen} className="tablet-area__pen" role="img" aria-label={onTablet ? "Your pen on the tablet" : "Your cursor on the screen"} />
            )}
          </div>
          {note && <p className="small muted">{note}</p>}
        </>
      ) : (
        <EmptyState icon={<IconPen />} title="No tablet set up yet">
          Set your tablet and its area in Gear to see your pen on it while the replay plays.
        </EmptyState>
      )}
    </Card>
  );
});

/** The tablet (or the screen) drawn: rulers in mm from the active area's top-left corner, the tablet's body, the
 * active area with a dot every centimetre, the area in use with its size, and its width and height measured. */
function Drawing({ view, d, width }: { view: TabletView; d: TabletDrawing; width: number }) {
  const px = (r: Rect) => onDrawing(d, r);
  const { surface, area } = view;
  const s = px(surface);
  if (view.unit === "px") {
    const pf = px(view.playfield);
    return (
      <svg className="tablet-area__svg" width={width} height={d.height} aria-hidden="true">
        <rect className="tablet-area__screen" {...s} />
        <rect className="tablet-area__playfield" {...pf} />
        <text className="tablet-area__model" x={s.x + s.width / 2} y={s.y + s.height - 8} textAnchor="middle">
          {view.screen.w} × {view.screen.h} px
        </text>
      </svg>
    );
  }
  const body = d.body && px(d.body);
  const a = area && px(area);
  const top = (body ?? s).y - 6; // the rulers' lines: above the tablet, left of it
  const left = (body ?? s).x - 6;
  const bottom = Math.max((body ?? s).y + (body ?? s).height, a ? a.y + a.height : 0) + 10;
  const right = Math.max((body ?? s).x + (body ?? s).width, a ? a.x + a.width : 0) + 10;
  const model = tabletOf(surface.w, surface.h)?.name;
  const dots: string[] = [];
  if (view.tablet)
    for (let x = MINOR_MM; x < surface.w; x += MINOR_MM)
      for (let y = MINOR_MM; y < surface.h; y += MINOR_MM) dots.push(`M${d.ox + x * d.k} ${d.oy + y * d.k}h0.01`);
  const b = BRACKET_MM * d.k;
  const corners = [
    `M${s.x} ${s.y + b}V${s.y}H${s.x + b}`,
    `M${s.x + s.width - b} ${s.y}H${s.x + s.width}V${s.y + b}`,
    `M${s.x + s.width} ${s.y + s.height - b}V${s.y + s.height}H${s.x + s.width - b}`,
    `M${s.x + b} ${s.y + s.height}H${s.x}V${s.y + s.height - b}`,
  ].join("");
  return (
    <svg className="tablet-area__svg" width={width} height={d.height} aria-hidden="true">
      {view.tablet && (
        <g className="tablet-area__ruler">
          {ticks(surface.w, MINOR_MM).map((v) => (
            <line key={`x${v}`} x1={d.ox + v * d.k} x2={d.ox + v * d.k} y1={top - (v % MAJOR_MM ? 3 : 6)} y2={top} />
          ))}
          {ticks(surface.w, MAJOR_MM).map((v) => (
            <text key={`xl${v}`} x={d.ox + v * d.k} y={top - 10} textAnchor="middle">
              {v}
            </text>
          ))}
          <text className="tablet-area__unit" x={d.ox + surface.w * d.k + 10} y={top - 3}>
            mm
          </text>
          {ticks(surface.h, MINOR_MM).map((v) => (
            <line key={`y${v}`} x1={left - (v % MAJOR_MM ? 3 : 6)} x2={left} y1={d.oy + v * d.k} y2={d.oy + v * d.k} />
          ))}
          {ticks(surface.h, MAJOR_MM).map((v) => (
            <text key={`yl${v}`} x={left - 10} y={d.oy + v * d.k} textAnchor="end" dominantBaseline="middle">
              {v}
            </text>
          ))}
        </g>
      )}
      {body && <rect className="tablet-area__body" {...body} />}
      <rect className={view.tablet ? "tablet-area__active" : "tablet-area__surface"} {...s} />
      {view.tablet && <path className="tablet-area__dots" d={dots.join("")} />}
      {view.tablet && <path className="tablet-area__corners" d={corners} />}
      {model && body && (
        <text className="tablet-area__model" x={s.x + s.width / 2} y={(s.y + s.height + body.y + body.height) / 2} textAnchor="middle" dominantBaseline="middle">
          {model}
        </text>
      )}
      {a && area && (
        <>
          <rect className="tablet-area__area" {...a} />
          {a.width >= LABEL_W && (
            <text className="tablet-area__size" x={a.x + 10} y={a.y + 8} dominantBaseline="hanging">
              {mm(area.w)} × {mm(area.h)}
            </text>
          )}
          <g className="tablet-area__measure">
            <path d={`M${a.x} ${a.y + a.height}V${bottom + 4}M${a.x + a.width} ${a.y + a.height}V${bottom + 4}`} />
            <path d={`M${a.x + a.width} ${a.y}H${right + 4}M${a.x + a.width} ${a.y + a.height}H${right + 4}`} />
          </g>
          <g className="tablet-area__dimension">
            <path d={`M${a.x} ${bottom}H${a.x + a.width}M${right} ${a.y}V${a.y + a.height}`} />
            <text x={a.x + a.width / 2} y={bottom + 10} textAnchor="middle" dominantBaseline="hanging">
              {mm(area.w)} mm
            </text>
            <text x={right + 10} y={a.y + a.height / 2} dominantBaseline="middle">
              {mm(area.h)} mm
            </text>
          </g>
        </>
      )}
    </svg>
  );
}

/** The area's numbers in one line: its size, shape, centre, how much of the tablet it is and how fast the cursor goes. */
function Numbers({ view }: { view: TabletView }) {
  const { area, surface, screen } = view;
  const fix = "Not set in Gear yet.";
  if (!area) {
    const pf = view.playfield;
    return (
      <Facts>
        <Fact label="Screen" value={`${screen.w} × ${screen.h}`} more="In px." />
        <Fact label="Playfield" value={`${Math.round(pf.w)} × ${Math.round(pf.h)}`} more="In px. This is where the notes are." />
      </Facts>
    );
  }
  const same = Math.abs(area.w / area.h - screen.w / screen.h) < 0.02;
  return (
    <Facts>
      <Fact label="Width" value={`${mm(area.w)} mm`} more={`The playfield is ${mm(view.playfield.w)} mm of it.`} />
      <Fact label="Height" value={`${mm(area.h)} mm`} more={`The playfield is ${mm(view.playfield.h)} mm of it.`} />
      <Fact
        label="Aspect"
        value={ratio(area.w, area.h)}
        more={same ? "It matches your screen." : `Your screen is ${ratio(screen.w, screen.h)}, so your aim is stretched.`}
      />
      <Fact
        label="Centre"
        value={view.tablet ? `${mm(area.x + area.w / 2)}, ${mm(area.y + area.h / 2)} mm` : NONE}
        more={!view.tablet ? fix : view.assumed ? "Assumed to be in the middle of the tablet." : "From the tablet's top left corner."}
      />
      <Fact
        label="Covers"
        value={view.tablet ? pct((area.w * area.h) / (surface.w * surface.h), 1) : NONE}
        more={view.tablet ? `This much of ${mm(surface.w)} × ${mm(surface.h)} mm.` : fix}
      />
      <Fact label="Speed" value={`${(screen.w / area.w).toFixed(1)} px/mm`} more={`On a ${screen.w} × ${screen.h} screen.`} />
    </Facts>
  );
}
