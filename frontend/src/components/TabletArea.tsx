/** The left card of the replay player (#199): the player's tablet drawn as on the Aim page (TabletDrawing), the pen
 * moving in it while the replay plays (a canvas over the drawing, drawn by the player), and the area's numbers above
 * it. A mouse player sees their mouse map: how far the mouse moves to cross the screen, and its path while the replay
 * plays. */
import { memo, type ReactNode, type Ref } from "react";

import { NONE, pct } from "../lib/format";
import { mm, ratio, type Rect, type TabletView } from "../lib/tablet";
import { Card, EmptyState, IconPen } from "../shared";
import { Fact, Facts } from "./Facts";
import { TabletDrawing } from "./TabletDrawing";

const HINT =
  "The part of your tablet you used in this play, with your pen moving on it. It is set in Gear. A mouse player sees the screen and the cursor.";
const MOUSE_HINT =
  "How your mouse moves: the frame is the way it goes to cross your screen, in mm (from its DPI and osu!'s sensitivity in Gear, with raw input), the dashed one osu!'s playfield. While the replay plays, the line is the last moment of your movement and each pink dot a press. Lifting the mouse isn't recorded in a replay, so it isn't shown.";

/** ``view``: the player's tablet and area (null: not set up yet); ``pen``: the canvas the player draws the pen on;
 * ``note``: what the drawing assumes for want of a setting.
 * Memoised: the player updates several times a second while it plays, and nothing here changes then. */
export const TabletAreaCard = memo(function TabletAreaCard({ view, pen, note }: { view: TabletView | null; pen?: Ref<HTMLCanvasElement>; note?: string }) {
  const onTablet = !!view?.area;
  const mouse = !!view?.mouse;
  return (
    <Card
      className="tablet-area"
      title={mouse ? "Mouse map" : view && !onTablet ? "Your screen" : "Tablet area"}
      hint={mouse ? MOUSE_HINT : HINT}
      sub={view && <Numbers view={view} />}
    >
      {view ? (
        <>
          <AreaDrawing view={view} className="tablet-area__drawing">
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
        </>
      ) : (
        <EmptyState icon={<IconPen />} title="No tablet set up yet">
          Set your tablet and its area in Gear to see your pen on it while the replay plays.
        </EmptyState>
      )}
    </Card>
  );
});

/** ``view`` drawn as on the Aim page, ``children`` (the pen's canvas) over it; ``label``: what it is, for a screen
 * reader (Gear's preview names it); ``className``: the drawing's panel. */
export function AreaDrawing({ view, label, className, children }: { view: TabletView; label?: string; className?: string; children?: ReactNode }) {
  const name = label ?? (view.mouse ? "Your mouse map" : view.area ? "Your tablet area" : "Your screen");
  return <TabletDrawing view={view} label={name} className={className} over={children} />;
}

/** The area's numbers in one line: its size, shape, centre, how much of the tablet it is and how fast the cursor goes;
 * for a mouse, how far it moves to cross the screen and the playfield, and how fast the cursor goes. */
function Numbers({ view }: { view: TabletView }) {
  const { area, surface, screen } = view;
  const fix = "Not set in Gear yet.";
  if (view.mouse) {
    const known = view.mouse.mm !== null;
    const way = (r: Rect) => (known ? `${mm(r.w)} × ${mm(r.h)}` : NONE);
    return (
      <Facts>
        <Fact label="Whole screen" value={way(surface)} more={known ? "mm of mouse movement." : "Your mouse DPI isn't set in Gear yet."} />
        <Fact label="Playfield" value={way(view.playfield)} more={known ? "mm: where the notes are." : "Your mouse DPI isn't set in Gear yet."} />
        <Fact label="Speed" value={view.mouse.mm ? `${(1 / view.mouse.mm).toFixed(1)} px/mm` : NONE} more={`On a ${screen.w} × ${screen.h} screen.`} />
      </Facts>
    );
  }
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
