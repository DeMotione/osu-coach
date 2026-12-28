/** What Setup Settings draws under the aim device's fields (#199): the tablet and the area on it, or how far the mouse
 * moves, as the replay player shows them, following every value while it is typed. */
import { pastEdge, previewView } from "../lib/tablet";
import type { Setup } from "./SetupForm";
import { AreaDrawing } from "./TabletArea";

export function AreaPreview({ setup: s }: { setup: Setup }) {
  const view = previewView(s);
  const mouse = s.device === "mouse";
  const note = mouse
    ? view?.mouse?.mm === null
      ? "Enter your mouse DPI to see how far your hand moves."
      : ""
    : !view
      ? "Pick your tablet, or enter the area's width and height, to see the area here."
      : !view.area
        ? "Enter the area's width and height to see it on your tablet."
        : !view.tablet
          ? "Pick your tablet to see where the area sits on it."
          : pastEdge(view)
            ? "Part of the area is off the tablet: the pen can't reach it there."
            : view.assumed
              ? "Enter Area X and Area Y to place the area: until then it is drawn in the middle."
              : "";
  return (
    <div className="area-preview">
      <h3 className="section__title">{mouse ? "Your mouse map" : "Your area on the tablet"}</h3>
      {view && <AreaDrawing view={view} label={mouse ? "Preview of your mouse map" : "Preview of your tablet area"} />}
      {note && <p className="small muted">{note}</p>}
    </div>
  );
}
