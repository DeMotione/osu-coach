/** The tablet of the replay player (#199): where the tablet, its area and the rulers are on the drawing (the svg of
 * TabletArea.tsx), and the pen moving in the area, drawn every frame on a canvas over that svg, so a miss can be seen
 * as a movement of the hand. */
import { C, type ChartTheme } from "../charts/palette";
import { frameAt, type Playback } from "../lib/replay";
import { penAt } from "../lib/replayStats";
import type { TabletView } from "../lib/tablet";
import { drawingLayout, drawingOnBox } from "./tabletLayout";

const PEN_TRAIL_MS = 600; // real time
/** Where the pen goes on the drawing of TabletDrawing.tsx in a box ``width`` × ``height`` px (as it is drawn there): px
 * per mm of the tablet (``k``) and where its 0, 0 is (``ox``, ``oy``). */
export interface PenPlace {
  k: number;
  ox: number;
  oy: number;
}

export function penPlace(view: TabletView, width: number, height: number): PenPlace {
  const l = drawingLayout(view, width); // the drawing measures its width as this box's
  const b = drawingOnBox(width, height);
  const x0 = l.playfield.x - view.playfield.x * l.k; // the drawing's units where the tablet's 0, 0 is
  const y0 = l.playfield.y - view.playfield.y * l.k;
  return { k: l.k * b.s, ox: b.x + x0 * b.s, oy: b.y + y0 * b.s };
}

/** Draw the pen at ``t`` (its path over the last moment, fading, and the pen, pink while a key is held) where ``d``
 * puts it on the drawing of ``view``; the canvas is ``width`` × ``height`` css px. */
export function drawPen(
  ctx: CanvasRenderingContext2D, view: TabletView, d: PenPlace, frames: Playback["frames"], rate: number, t: number,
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
  ctx.lineWidth = 4;
  ctx.lineJoin = "round";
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
  ctx.arc(X(p.x), Y(p.y), pressed ? 9 : 8, 0, Math.PI * 2);
  ctx.fillStyle = pressed ? C.accent : theme.text;
  ctx.fill();
  ctx.restore();
}
