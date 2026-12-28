/** Gear's drawing of what the player aims on: the tablet with their area on it (red when it goes over the edge), or the
 * space their mouse needs to cross the screen. It follows the fields under it as they are typed. */
import type { Schemas } from "../api/client";
import { cx } from "../lib/cx";
import { pct } from "../lib/format";
import { mm, mouseSpace, overEdge, ratio, size, tabletView, type TabletView } from "../lib/tablet";
import { TabletDrawing } from "./TabletDrawing";

type Setup = Schemas["SetupModel"];

const NOWHERE = { x: 0, y: 0, w: 0, h: 0 };
/** Space in whole mm: a mouse isn't placed more exactly. */
const whole = (v: number) => (v < 10 ? Math.max(0.1, Math.round(v * 10) / 10) : Math.round(v));

/** ``view`` without the playfield: here only the area counts. */
const bare = (view: TabletView): TabletView => {
  const a = view.area;
  return { ...view, playfield: a ? { x: a.x + a.w / 2, y: a.y + a.h / 2, w: 0, h: 0 } : NOWHERE };
};

/** The drawing, and under it what it says or what is missing for it. */
export function AimSpace({ setup: s }: { setup: Setup }) {
  if (s.device === "mouse") {
    const space = mouseSpace(s);
    const [w, h] = space ? [whole(space.w), whole(space.h)] : [0, 0];
    return (
      <div className="aim-space aim-space--mouse">
        {space ? (
          <TabletDrawing view={bare(spaceView(w, h))} label={`The space your mouse needs, ${size(w, h)} mm`} />
        ) : (
          <TabletDrawing view={bare({ ...spaceView(1, 1), area: null })} label="The space your mouse needs, not known yet" />
        )}
        <p className="gear__note">{space ? `You move your mouse ${mm(space.w / 10)} cm to cross the screen.` : "Fill in your mouse DPI to see how far you move to cross the screen."}</p>
      </div>
    );
  }
  const view = tabletView(s);
  const known = !!s.tablet_w_mm && !!s.tablet_h_mm;
  const over = overEdge(view);
  if (!view.area) {
    const surface = known ? { x: 0, y: 0, w: s.tablet_w_mm as number, h: s.tablet_h_mm as number } : { x: 0, y: 0, w: 16, h: 10 };
    const empty: TabletView = { ...view, unit: "mm", surface, frame: surface, tablet: known };
    return (
      <div className={cx("aim-space", !known && "aim-space--unknown")}>
        <TabletDrawing view={bare(empty)} label="Your tablet, without your area" />
        <p className="gear__note">Fill in the width and height of your area.</p>
      </div>
    );
  }
  return (
    <div className={cx("aim-space", over && "aim-space--over")}>
      <TabletDrawing view={bare(view)} label={`Your area on the tablet, ${size(view.area.w, view.area.h)} mm${over ? ", over its edge" : ""}`} />
      <p className="gear__note">{areaSays(view, over)}</p>
    </div>
  );
}

function areaSays(view: TabletView, over: boolean): string {
  const { area: a, surface } = view;
  if (!a) return "";
  if (over) return "Your area goes over the edge of the tablet. Check the width, height, X and Y.";
  const shape = `Its shape is ${ratio(a.w, a.h)}.`;
  if (!view.tablet) return `Pick your tablet to see where your area lies on it. ${shape}`;
  const covers = `Your area covers ${pct((a.w * a.h) / (surface.w * surface.h), 0)} of the tablet (${size(surface.w, surface.h)} mm).`;
  return view.assumed ? `${covers} ${shape} Fill in X and Y to see where it lies.` : `${covers} ${shape}`;
}

/** A space of ``w`` × ``h`` mm on the drawing, with the room around it that an area on an unknown tablet has. */
function spaceView(w: number, h: number): TabletView {
  const k = Math.min(568 / w, 412 / h);
  const surface = { x: 0, y: 0, w: 784 / k, h: 490 / k };
  const area = { x: (surface.w - w) / 2, y: (surface.h - h) / 2, w, h };
  return { unit: "mm", surface, frame: surface, tablet: true, area, assumed: false, playfield: area, screen: { w, h } };
}
