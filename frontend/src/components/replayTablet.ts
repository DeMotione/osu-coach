/** The tablet of the replay player (#199): where the tablet, its area and the rulers are on the drawing (the svg of
 * TabletArea.tsx), and the pen moving in the area, drawn every frame on a canvas over that svg, so a miss can be seen
 * as a movement of the hand. */
import { C, type ChartTheme } from "../charts/palette";
import { frameAt, type Playback } from "../lib/replay";
import { penAt } from "../lib/replayStats";
import { layout, type Layout, type Rect, type TabletView } from "../lib/tablet";

const PEN_TRAIL_MS = 600; // real time
const MOUSE_TRAIL_MS = 1500; // longer: how the hand moved from note to note
const MOUSE = { w: 16, h: 26 }; // the mouse on its map, px: a sign of where it is, not its size
const MAX_H = 320; // the drawing's height at most (px)
/** The tablet's body around its active area, of the active area's width (a Wacom CTL-472 is about this). */
const BODY = 0.18;
const MARGINS = {
  mm: { left: 34, top: 30, right: 40, bottom: 30 }, // the rulers left and above, the area's height right, its width below
  px: { left: 6, top: 6, right: 6, bottom: 6 },
};

/** The drawing of ``view`` ``width`` px wide: its layout, the tablet's ``body`` (null: no tablet known, or a screen). */
export interface TabletDrawing extends Layout {
  body: Rect | null;
}

export function tabletDrawing(view: TabletView, width: number): TabletDrawing {
  const { frame, surface } = view;
  const pad = surface.w * BODY;
  const body = view.tablet ? { x: surface.x - pad, y: surface.y - pad, w: surface.w + 2 * pad, h: surface.h + 2 * pad } : null;
  const box = body ? union(body, frame) : frame;
  return { ...layout(box, width, MAX_H, MARGINS[view.unit]), body };
}

function union(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

/** Draw the pen (on a mouse map the mouse, with a dot at each press) at ``t``: its path over the last moment, fading,
 * and the pen, pink while a key is held, on the drawing ``d`` of ``view``; the canvas is ``width`` × ``height`` css px. */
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
  const from = Math.max(0, frameAt(frames.t, t - (view.mouse ? MOUSE_TRAIL_MS : PEN_TRAIL_MS) * rate));
  ctx.save();
  ctx.strokeStyle = theme.text;
  ctx.lineCap = "round";
  ctx.lineWidth = 1.25;
  const presses: { x: number; y: number; a: number }[] = [];
  let p = penAt(frames.x[from], frames.y[from], playfield);
  for (let i = from + 1; i <= to; i++) {
    const q = penAt(frames.x[i], frames.y[i], playfield);
    ctx.globalAlpha = 0.1 + 0.8 * ((i - from) / Math.max(1, to - from));
    ctx.beginPath();
    ctx.moveTo(X(p.x), Y(p.y));
    ctx.lineTo(X(q.x), Y(q.y));
    ctx.stroke();
    if (frames.keys[i] & 15 & ~frames.keys[i - 1]) presses.push({ ...q, a: ctx.globalAlpha });
    p = q;
  }
  const pressed = (frames.keys[to] & 15) !== 0;
  if (view.mouse) {
    ctx.fillStyle = C.accent;
    for (const at of presses) {
      ctx.globalAlpha = at.a;
      ctx.beginPath();
      ctx.arc(X(at.x), Y(at.y), 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    drawMouse(ctx, X(p.x), Y(p.y), pressed, theme);
    ctx.restore();
    return;
  }
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.arc(X(p.x), Y(p.y), pressed ? 3.5 : 3, 0, Math.PI * 2);
  ctx.fillStyle = pressed ? C.accent : theme.text;
  ctx.fill();
  ctx.restore();
}

/** A mouse seen from above, its middle at ``x``, ``y``, filled pink while a key is held. */
function drawMouse(ctx: CanvasRenderingContext2D, x: number, y: number, pressed: boolean, theme: ChartTheme): void {
  const { w, h } = MOUSE;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - h / 2, w, h, w / 2);
  ctx.fillStyle = pressed ? C.accent : theme.surface;
  ctx.fill();
  ctx.strokeStyle = theme.text;
  ctx.lineWidth = 1.5;
  ctx.moveTo(x, y - h / 2 + 5); // its wheel
  ctx.lineTo(x, y - h / 2 + 9);
  ctx.stroke();
}
