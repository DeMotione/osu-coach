/** The tablet of the replay player (#199): where the tablet, its area and the rulers are on the drawing (the svg of
 * TabletArea.tsx), and the pen moving in the area, drawn every frame on a canvas over that svg, so a miss can be seen
 * as a movement of the hand. */
import { C, type ChartTheme } from "../charts/palette";
import { cursorPath, frameAt, type Playback } from "../lib/replay";
import { penAt } from "../lib/replayStats";
import type { TabletView } from "../lib/tablet";
import { drawingLayout, drawingOnBox } from "./tabletLayout";

const PEN_TRAIL_MS = 600; // real time
const MOUSE_TRAIL_MS = 1500; // longer: how the hand moved from note to note
const MOUSE = { w: 22, h: 34 }; // the mouse on its map, px: a sign of where it is, not its size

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

/** Draw the pen (on a mouse map the mouse, with a dot at each press) at ``t``: its path over the last moment, fading,
 * and the pen, pink while a key is held, where ``d`` puts it on the drawing of ``view``; the canvas is ``width`` ×
 * ``height`` css px. */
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
  const trail = (view.mouse ? MOUSE_TRAIL_MS : PEN_TRAIL_MS) * rate;
  ctx.save();
  ctx.strokeStyle = theme.text;
  ctx.lineCap = "round";
  ctx.lineWidth = view.mouse ? 2.5 : 4;
  ctx.lineJoin = "round";
  const presses: { x: number; y: number; a: number }[] = [];
  const strength = (age: number) => 0.1 + 0.8 * (1 - age);
  const path = cursorPath(frames, t, trail);
  let p = penAt(path[0].x, path[0].y, playfield);
  for (const at of path.slice(1)) {
    const q = penAt(at.x, at.y, playfield);
    ctx.globalAlpha = strength(at.age);
    ctx.beginPath();
    ctx.moveTo(X(p.x), Y(p.y));
    ctx.lineTo(X(q.x), Y(q.y));
    ctx.stroke();
    p = q;
  }
  for (let i = to; i > 0 && frames.t[i] >= t - trail; i--) {
    if (frames.keys[i] & 15 & ~frames.keys[i - 1]) presses.push({ ...penAt(frames.x[i], frames.y[i], playfield), a: strength((t - frames.t[i]) / trail) });
  }
  const pressed = (frames.keys[to] & 15) !== 0;
  if (view.mouse) {
    ctx.fillStyle = C.accent;
    for (const at of presses) {
      ctx.globalAlpha = at.a;
      ctx.beginPath();
      ctx.arc(X(at.x), Y(at.y), 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    drawMouse(ctx, X(p.x), Y(p.y), pressed, theme);
    ctx.restore();
    return;
  }
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.arc(X(p.x), Y(p.y), pressed ? 9 : 8, 0, Math.PI * 2);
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
