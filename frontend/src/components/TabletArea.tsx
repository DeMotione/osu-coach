/** The left card of the replay player (#199): the player's tablet with its rulers, the active area and the area in
 * use, measured, the pen moving in it while the replay plays (a canvas over the drawing, drawn by the player), and
 * the area's numbers under it. A mouse player sees their mouse map: how far the mouse moves to cross the screen, and
 * its path while the replay plays. */
import { memo, useEffect, useRef, useState, type ReactNode, type Ref } from "react";

import { pct } from "../lib/format";
import { mm, onDrawing, ratio, roundStep, tabletOf, ticks, type Rect, type TabletView } from "../lib/tablet";
import { Card, EmptyState, IconPen, Stat, Tiles } from "../shared";
import { tabletDrawing, type TabletDrawing } from "./replayTablet";

const MINOR_MM = 10; // the rulers' ticks, and the dots of the active area
const MAJOR_MM = 50; // numbered ticks
const BRACKET_MM = 5; // the active area's corners
const LABEL_W = 64; // the area's size is written in it when it is this wide (px)

const HINT =
  "Your tablet as it is set in Setup Settings: the active area (dashed), the area you play on (pink) and, while the replay plays, where your pen goes in it.";
const MOUSE_HINT =
  "How your mouse moves: the frame is the way it goes to cross your screen, in mm (from its DPI and osu!'s sensitivity in Setup Settings, with raw input), the dashed one osu!'s playfield. While the replay plays, the line is the last moment of your movement and each pink dot a press. Lifting the mouse isn't recorded in a replay, so it isn't shown.";

/** ``view``: the player's tablet and area (null: not set up yet); ``pen``: the canvas the player draws the pen on;
 * ``note``: what the drawing assumes for want of a setting; ``children``: under the numbers (picking a replay).
 * Memoised: the player updates several times a second while it plays, and nothing here changes then. */
export const TabletAreaCard = memo(function TabletAreaCard({ view, pen, note, children }: { view: TabletView | null; pen?: Ref<HTMLCanvasElement>; note?: string; children?: ReactNode }) {
  const onTablet = !!view?.area;
  const mouse = !!view?.mouse;
  return (
    <Card className="tablet-area" title={mouse ? "Mouse map" : view && !onTablet ? "Your screen" : "Tablet area"} hint={mouse ? MOUSE_HINT : HINT}>
      {view ? (
        <>
          <AreaDrawing view={view}>
            {pen && (
              <canvas
                ref={pen}
                className="tablet-area__pen"
                role="img"
                aria-label={mouse ? "Your mouse's movement" : onTablet ? "Your pen on the tablet" : "Your cursor on the screen"}
              />
            )}
          </AreaDrawing>
          {note && <p className="small muted">{note}</p>}
          <Facts view={view} />
        </>
      ) : (
        <EmptyState icon={<IconPen />} title="No tablet set up yet">
          Set your tablet and its area in Setup Settings to see your pen on it while the replay plays.
        </EmptyState>
      )}
      {children && <div className="tablet-area__pick">{children}</div>}
    </Card>
  );
});

/** ``view`` drawn as wide as its box, ``children`` (the pen's canvas) over it; ``label``: what it is, when it stands
 * alone. */
export function AreaDrawing({ view, label, children }: { view: TabletView; label?: string; children?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    setWidth(el.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const d = tabletDrawing(view, width);
  return (
    <div className="tablet-area__drawing" ref={box} role={label ? "img" : undefined} aria-label={label}>
      {width > 0 && (view.mouse ? <MouseDrawing view={view} d={d} width={width} /> : <Drawing view={view} d={d} width={width} />)}
      {children}
    </div>
  );
}

/** The way a mouse goes to cross the screen, with rulers in mm (none when its DPI isn't known), and the playfield. */
function MouseDrawing({ view, d, width }: { view: TabletView; d: TabletDrawing; width: number }) {
  const { surface, screen } = view;
  const s = onDrawing(d, surface);
  const major = roundStep(surface.w, 5);
  const minor = major / 5;
  const isMajor = (v: number) => Math.abs(v / major - Math.round(v / major)) < 1e-6;
  const top = s.y - 6;
  const left = s.x - 6;
  return (
    <svg className="tablet-area__svg" width={width} height={d.height} aria-hidden="true">
      {view.unit === "mm" && (
        <g className="tablet-area__ruler">
          {ticks(surface.w, minor).map((v) => (
            <line key={`x${v}`} x1={d.ox + v * d.k} x2={d.ox + v * d.k} y1={top - (isMajor(v) ? 6 : 3)} y2={top} />
          ))}
          {ticks(surface.w, major).map((v) => (
            <text key={`xl${v}`} x={d.ox + v * d.k} y={top - 10} textAnchor="middle">
              {v}
            </text>
          ))}
          <text className="tablet-area__unit" x={s.x + s.width + 10} y={top - 3}>
            mm
          </text>
          {ticks(surface.h, minor).map((v) => (
            <line key={`y${v}`} x1={left - (isMajor(v) ? 6 : 3)} x2={left} y1={d.oy + v * d.k} y2={d.oy + v * d.k} />
          ))}
          {ticks(surface.h, major).map((v) => (
            <text key={`yl${v}`} x={left - 10} y={d.oy + v * d.k} textAnchor="end" dominantBaseline="middle">
              {v}
            </text>
          ))}
        </g>
      )}
      <rect className="tablet-area__screen" {...s} />
      <rect className="tablet-area__playfield" {...onDrawing(d, view.playfield)} />
      <text className="tablet-area__model" x={s.x + s.width / 2} y={s.y + s.height - 8} textAnchor="middle">
        {screen.w} × {screen.h} px
      </text>
    </svg>
  );
}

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
            <text className="tablet-area__size" x={a.x + 4} y={a.y + 4} dominantBaseline="hanging">
              {mm(area.w)} × {mm(area.h)}
            </text>
          )}
          <g className="tablet-area__measure">
            <path d={`M${a.x} ${a.y + a.height}V${bottom + 4}M${a.x + a.width} ${a.y + a.height}V${bottom + 4}`} />
            <path d={`M${a.x + a.width} ${a.y}H${right + 4}M${a.x + a.width} ${a.y + a.height}H${right + 4}`} />
          </g>
          <g className="tablet-area__dimension">
            <path d={`M${a.x} ${bottom}H${a.x + a.width}M${right} ${a.y}V${a.y + a.height}`} />
            <text x={a.x + a.width / 2} y={bottom + 8} textAnchor="middle" dominantBaseline="hanging">
              {mm(area.w)} mm
            </text>
            <text x={right + 8} y={a.y + a.height / 2} textAnchor="middle" transform={`rotate(90 ${right + 8} ${a.y + a.height / 2})`}>
              {mm(area.h)} mm
            </text>
          </g>
        </>
      )}
    </svg>
  );
}

/** The area's numbers: its size, centre, shape, how much of the tablet it is and how fast the cursor goes. */
function Facts({ view }: { view: TabletView }) {
  const { area, surface, screen } = view;
  const fix = "not set in Setup";
  if (view.mouse) {
    const known = view.mouse.mm !== null;
    const way = (r: Rect) => (known ? `${mm(r.w)} × ${mm(r.h)}` : "–");
    return (
      <Tiles n={3}>
        <Stat label="Whole screen" value={way(surface)} note={known ? "mm of mouse movement" : "mouse DPI not set in Setup"} />
        <Stat label="Playfield" value={way(view.playfield)} note={known ? "mm: where the notes are" : "mouse DPI not set in Setup"} />
        <Stat label="Speed" value={view.mouse.mm ? `${(1 / view.mouse.mm).toFixed(1)} px/mm` : "–"} note={`on a ${screen.w} × ${screen.h} screen`} />
      </Tiles>
    );
  }
  if (!area) {
    const pf = view.playfield;
    return (
      <Tiles n={2}>
        <Stat label="Screen" value={`${screen.w} × ${screen.h}`} note="px" />
        <Stat label="Playfield" value={`${Math.round(pf.w)} × ${Math.round(pf.h)}`} note="px: where the notes are" />
      </Tiles>
    );
  }
  const same = Math.abs(area.w / area.h - screen.w / screen.h) < 0.02;
  return (
    <Tiles n={3}>
      <Stat label="Width" value={`${mm(area.w)} mm`} note={`the playfield ${mm(view.playfield.w)} mm of it`} />
      <Stat label="Height" value={`${mm(area.h)} mm`} note={`the playfield ${mm(view.playfield.h)} mm of it`} />
      <Stat
        label="Centre"
        value={view.tablet ? `${mm(area.x + area.w / 2)}, ${mm(area.y + area.h / 2)} mm` : "–"}
        note={!view.tablet ? fix : view.assumed ? "Assumed centred" : "from the tablet's top-left corner"}
      />
      <Stat
        label="Aspect"
        value={ratio(area.w, area.h)}
        note={same ? "Matches your screen" : `Your screen is ${ratio(screen.w, screen.h)}: aim is stretched`}
      />
      <Stat label="Covers" value={view.tablet ? pct((area.w * area.h) / (surface.w * surface.h), 1) : "–"} note={view.tablet ? `of ${mm(surface.w)} × ${mm(surface.h)} mm` : fix} />
      <Stat label="Speed" value={`${(screen.w / area.w).toFixed(1)} px/mm`} note={`on a ${screen.w} × ${screen.h} screen`} />
    </Tiles>
  );
}
