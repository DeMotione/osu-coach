/** The tablet of the replay player (#199): where the tablet, its area and the rulers are on the drawing (the svg of
 * TabletArea.tsx), and the pen moving in the area, drawn every frame on a canvas over that svg, so a miss can be seen
 * as a movement of the hand. */
import { C, type ChartTheme } from "../charts/palette";
import { frameAt, type Playback } from "../lib/replay";
import { penAt } from "../lib/replayStats";
import { layout, type Layout, type Rect, type TabletView } from "../lib/tablet";

const PEN_TRAIL_MS = 600; // real time
const MAX_H = 320; // the drawing's height at most (px)
/** The tablet's body around its active area, of the active area's width (a Wacom CTL-472 is about this). */
const BODY = 0.18;
const MARGINS = {
  mm: { left: 40, top: 36, right: 84, bottom: 48 }, // the rulers left and above, the area's height right, its width below
  px: { left: 16, top: 16, right: 16, bottom: 16 },
};

/** The drawing of ``view`` in a box ``width`` × ``height`` px (centred in it; without a height at most MAX_H high): its layout, the tablet's ``body`` (null: no tablet known, or a screen). */
export interface TabletDrawing extends Layout {
  body: Rect | null;
}

export function tabletDrawing(view: TabletView, width: number, height?: number): TabletDrawing {
  const { frame, surface } = view;
  const pad = surface.w * BODY;
  const body = view.tablet ? { x: surface.x - pad, y: surface.y - pad, w: surface.w + 2 * pad, h: surface.h + 2 * pad } : null;
  const box = body ? union(body, frame) : frame;
  const l = layout(box, width, height || MAX_H, MARGINS[view.unit]);
  if (!height) return { ...l, body };
  return { ...l, oy: l.oy + Math.max(0, (height - l.height) / 2), height, body };
}

function union(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

/** Draw the pen at ``t`` (its path over the last moment, fading, and the pen, pink while a key is held) on the
 * drawing ``d`` of ``view``; the canvas is ``width`` × ``height`` css px. */
export function drawPen(
  ctx: CanvasRenderingContext2D, view: TabletView, d: TabletDrawing, frames: Playback["frames"], rate: number, t: number,
  width: number, height: number, theme: ChartTheme,
): void {
  ctx.clearRect(0, 0, width, height);
  const to = frameAt(frames.t, t);
  if (to < 0) return;
  const X = (x: number) => d.ox + x * d.k;
  const Y = (y: number) => d.oy + y * d.k;
  const { playfield } = view;
  const from = Math.max(0, frameAt(frames.t, t - PEN_TRAIL_MS * rate));
  ctx.save();
  ctx.strokeStyle = theme.text;
  ctx.lineCap = "round";
  ctx.lineWidth = 3;
  let p = penAt(frames.x[from], frames.y[from], playfield);
  for (let i = from + 1; i <= to; i++) {
    const q = penAt(frames.x[i], frames.y[i], playfield);
    ctx.globalAlpha = 0.1 + 0.8 * ((i - from) / Math.max(1, to - from));
    ctx.beginPath();
    ctx.moveTo(X(p.x), Y(p.y));
    ctx.lineTo(X(q.x), Y(q.y));
    ctx.stroke();
    p = q;
  }
  ctx.globalAlpha = 1;
  const pressed = (frames.keys[to] & 15) !== 0;
  ctx.beginPath();
  ctx.arc(X(p.x), Y(p.y), pressed ? 7 : 6, 0, Math.PI * 2);
  ctx.fillStyle = pressed ? C.accent : theme.text;
  ctx.fill();
  ctx.restore();
}
