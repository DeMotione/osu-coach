/** The numbers above a drawing in one line: "Width 58 mm   Height 42 mm". */
import type { ReactNode } from "react";

import type { Schemas } from "../api/client";
import { int, NONE, pct } from "../lib/format";
import { mm, ratio, size, type TabletView } from "../lib/tablet";
import { Hint } from "../shared";

export function Facts({ children }: { children: ReactNode }) {
  return <div className="facts">{children}</div>;
}

/** One of them; ``more``: what else there is to say about it, when it is pointed at. */
export function Fact({ label, value, more }: { label: string; value: ReactNode; more?: string }) {
  return (
    <div className="stat facts__item">
      <span>{label}</span>
      <b>{more ? <Hint text={more}><span className="stat__value">{value}</span></Hint> : <span className="stat__value">{value}</span>}</b>
    </div>
  );
}

const FIX = "Not set in Gear yet.";

/** The area in use and where it sits on the tablet, or the screen and the mouse's settings. */
export function TabletFacts({ view, setup: s }: { view: TabletView; setup: Schemas["SetupModel"] }) {
  const { area: a, surface, playfield: pf, screen } = view;
  if (!a) {
    return (
      <>
        <Fact label="Screen" value={`${screen.w} × ${screen.h}`} more="In px." />
        <Fact label="Playfield" value={`${Math.round(pf.w)} × ${Math.round(pf.h)}`} more="In px. This is where the notes are." />
        {s.device !== "tablet" && (
          <>
            <Fact label="Mouse DPI" value={s.mouse_dpi ? int(s.mouse_dpi) : NONE} more={s.mouse_dpi ? undefined : FIX} />
            <Fact label="osu! sensitivity" value={s.ingame_sens ? `${s.ingame_sens}x` : NONE} more={s.ingame_sens ? undefined : FIX} />
          </>
        )}
      </>
    );
  }
  const placed = view.tablet && !view.assumed;
  return (
    <>
      <Fact label="Width" value={`${mm(a.w)} mm`} more={`The playfield is ${mm(pf.w)} mm of it.`} />
      <Fact label="Height" value={`${mm(a.h)} mm`} more={`The playfield is ${mm(pf.h)} mm of it.`} />
      <Fact label="Aspect" value={ratio(a.w, a.h)} more={`Your screen is ${ratio(screen.w, screen.h)}.`} />
      <Fact label="Centre" value={placed ? `${mm(a.x + a.w / 2)}, ${mm(a.y + a.h / 2)} mm` : NONE} more={placed ? "From the tablet's top left corner." : FIX} />
      <Fact label="Covers" value={view.tablet ? pct((a.w * a.h) / (surface.w * surface.h), 0) : NONE} more={view.tablet ? `This much of ${size(surface.w, surface.h)} mm.` : FIX} />
    </>
  );
}
