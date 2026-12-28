/** The left card of the replay player (#199): the player's tablet drawn as on the Aim page (TabletDrawing), the pen
 * moving in it while the replay plays (a canvas over the drawing, drawn by the player), and the area's numbers above
 * it. A mouse player sees the screen and the cursor on it. */
import { memo, type Ref } from "react";

import { NONE, pct } from "../lib/format";
import { mm, ratio, type TabletView } from "../lib/tablet";
import { Card, EmptyState, IconPen } from "../shared";
import { Fact, Facts } from "./Facts";
import { TabletDrawing } from "./TabletDrawing";

const HINT =
  "The part of your tablet you used in this play, with your pen moving on it. It is set in Gear. A mouse player sees the screen and the cursor.";

/** ``view``: the player's tablet and area (null: not set up yet); ``pen``: the canvas the player draws the pen on;
 * ``note``: what the drawing assumes for want of a setting.
 * Memoised: the player updates several times a second while it plays, and nothing here changes then. */
export const TabletAreaCard = memo(function TabletAreaCard({ view, pen, note }: { view: TabletView | null; pen?: Ref<HTMLCanvasElement>; note?: string }) {
  const onTablet = !!view?.area;
  return (
    <Card className="tablet-area" title={view && !onTablet ? "Your screen" : "Tablet area"} hint={HINT} sub={view && <Numbers view={view} />}>
      {view ? (
        <>
          <TabletDrawing
            view={view}
            className="tablet-area__drawing"
            label={onTablet ? "Your tablet area" : "Your screen"}
            over={pen && <canvas ref={pen} className="tablet-area__pen" role="img" aria-label={onTablet ? "Your pen on the tablet" : "Your cursor on the screen"} />}
          />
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
