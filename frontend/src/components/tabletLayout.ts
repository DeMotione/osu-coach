/** Where the tablet, its area and the playfield are on the drawing of TabletDrawing.tsx, for what is drawn on it: in the
 * units of its view box, so nothing moves when the drawing is resized. */
import type { Rect, TabletView } from "../lib/tablet";

/** The drawing's shape. */
export const DRAWING = { w: 1000, h: 620 };
const TEXT = 20; // the drawing's text, and
const MIN_TEXT_PX = 13; // how small it may get on the screen (px)

/** A rect as svg's attributes. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DrawingLayout {
  /** the drawing's units per mm (or per px of a screen) */
  k: number;
  /** px on the screen per unit of the drawing */
  scale: number;
  /** the size of its text */
  text: number;
  surface: Box;
  area: Box | null;
  playfield: Box;
  /** the lines that measure the area: ``across`` under it (its y), ``down`` right of it (its x) */
  measure: { across: number; down: number } | null;
}

/** An area on no known tablet: a plain surface of a tablet's shape (16 : 10) a little larger than it. */
function plain(area: Rect): Rect {
  const h = Math.max(area.h * 1.19, (area.w * 1.19) / 1.6);
  const w = h * 1.6;
  return { x: area.x + (area.w - w) / 2, y: area.y + (area.h - h) / 2, w, h };
}

/** Where the drawing is in a box ``w`` × ``h`` px it is centred in (as an svg's view box meets its box): its scale
 * (px per unit) and its top-left corner. */
export function drawingOnBox(w: number, h: number): { s: number; x: number; y: number } {
  const s = Math.min(w / DRAWING.w, h / DRAWING.h);
  return { s, x: (w - DRAWING.w * s) / 2, y: (h - DRAWING.h * s) / 2 };
}

/** ``view`` on a drawing ``width`` px wide; ``close``: only its playfield, as large as fits (#214). */
export function drawingLayout(view: TabletView, width: number, close = false): DrawingLayout {
  const area = close ? null : view.area;
  const scale = (width || DRAWING.w) / DRAWING.w;
  const text = Math.max(TEXT, MIN_TEXT_PX / scale);
  const surface = area && !view.tablet ? plain(area) : view.surface;
  const frame = close ? view.playfield : area && !view.tablet ? surface : view.frame;
  // room for the measuring lines and their text: right of the tablet and under it; a screen has none
  const edge = close ? 20 : 50;
  const room = area ? { left: text > TEXT ? 24 : 70, top: 30, right: 62 + 4.2 * text, bottom: 80 + text } : { left: edge, top: edge, right: edge, bottom: edge };
  const [w, h] = [DRAWING.w - room.left - room.right, DRAWING.h - room.top - room.bottom];
  const k = Math.min(w / frame.w, h / frame.h);
  const x0 = room.left + (w - frame.w * k) / 2 - frame.x * k;
  const y0 = room.top + (h - frame.h * k) / 2 - frame.y * k;
  const box = (r: Rect): Box => ({ x: x0 + r.x * k, y: y0 + r.y * k, width: r.w * k, height: r.h * k });
  const all = box(frame);
  return {
    k, scale, text,
    surface: box(surface),
    area: area && box(area),
    playfield: box(view.playfield),
    measure: area && { across: all.y + all.height + 40, down: all.x + all.width + 36 },
  };
}
