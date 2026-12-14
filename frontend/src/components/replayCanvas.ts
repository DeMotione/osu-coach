/** Draws one moment of a replay on a canvas (#199): the notes as they were played, the judgements and mistakes, and
 * the cursor with its trail. The colours are the charts' (canvas can't read CSS variables). */
import { C, INK, RESULT_COLORS, faded, type ChartTheme } from "../charts/palette";
import {
  FADE_OUT_MS,
  JUDGEMENT_MS,
  TRAIL_MS,
  ballProgress,
  frameAt,
  cursorAt,
  noteOpacity,
  pointAt,
  type Mistake,
  type Playback,
  type PlaybackNote,
  type SliderPath,
} from "../lib/replay";

/** osu!'s frame around the 512 × 384 playfield: 640 × 480, so notes at the edge still fit. */
export const FRAME_W = 640;
export const FRAME_H = 480;
const PAD_X = (FRAME_W - 512) / 2;
const PAD_Y = (FRAME_H - 384) / 2;

/** The combo colours: the osu! accents of the charts. */
export const COMBO_COLOURS = [C.accent, C.info, C.purple, C.yellow];
/** A mistake's colour, on the playfield and on the timeline (the `--chart-*` tokens of the same values). */
export const MISTAKE_COLOURS: Record<Mistake["kind"], string> = { miss: C.missRed, slider_break: C.orange, slider_end: C.yellow };

export interface Scene {
  pb: Playback;
  paths: (SliderPath | null)[];
  theme: ChartTheme;
  font: string;
}

/** Draw the moment ``t`` (map time, ms) on ``ctx``, ``width`` css px wide (4:3). */
export function drawReplay(ctx: CanvasRenderingContext2D, scene: Scene, t: number, width: number): void {
  const { pb, theme } = scene;
  const s = width / FRAME_W;
  const X = (x: number) => (x + PAD_X) * s;
  const Y = (y: number) => (y + PAD_Y) * s;
  const r = pb.radius * s;
  ctx.clearRect(0, 0, width, FRAME_H * s);

  // the playfield's edge
  ctx.save();
  ctx.strokeStyle = theme.line;
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.strokeRect(X(0), Y(0), 512 * s, 384 * s);
  ctx.restore();

  // the notes: a later note under an earlier one, as in the game
  for (let i = pb.notes.length - 1; i >= 0; i--) {
    const note = pb.notes[i];
    const a = noteOpacity(note, t, pb);
    if (a <= 0) continue;
    const colour = COMBO_COLOURS[note.colour % COMBO_COLOURS.length];
    if (note.kind === "spinner") drawSpinner(ctx, note, t, a, X, Y, s, theme);
    else if (note.kind === "slider") drawSlider(ctx, note, scene.paths[i], t, a, colour, X, Y, r, scene);
    else drawCircle(ctx, note.x, note.y, note.combo, t < note.time ? a : a * fadeAfter(t, note.time), colour, X, Y, r, scene);
    if (note.kind !== "spinner" && t < note.time && !pb.hidden) drawApproach(ctx, note, t, a, colour, X, Y, r, pb.preempt);
  }

  // 100s and 50s where they were judged, mistakes where they happened
  for (const note of pb.notes) {
    if (note.result !== 100 && note.result !== 50) continue;
    const at = note.kind === "circle" ? note.time : note.end_time;
    if (t < at || t > at + JUDGEMENT_MS) continue;
    const k = 1 - (t - at) / JUDGEMENT_MS;
    ctx.save();
    ctx.globalAlpha = k;
    ctx.fillStyle = RESULT_COLORS[note.result];
    ctx.font = `700 ${Math.round(r * 0.7)}px ${scene.font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(note.result), X(note.x), Y(note.y) - r * 1.2);
    ctx.restore();
  }
  for (const m of pb.mistakes) {
    if (t < m.time || t > m.time + JUDGEMENT_MS) continue;
    drawCross(ctx, X(m.x), Y(m.y), r * (m.kind === "miss" ? 0.6 : 0.45), MISTAKE_COLOURS[m.kind], 1 - (t - m.time) / JUDGEMENT_MS, s);
  }

  drawCursor(ctx, pb, t, X, Y, r, s, theme);
}

const fadeAfter = (t: number, at: number) => Math.max(0, 1 - (t - at) / FADE_OUT_MS);

function drawCircle(
  ctx: CanvasRenderingContext2D, x: number, y: number, combo: number, a: number, colour: string,
  X: (v: number) => number, Y: (v: number) => number, r: number, scene: Scene,
) {
  if (a <= 0) return;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.beginPath();
  ctx.arc(X(x), Y(y), r * 0.94, 0, Math.PI * 2);
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, r * 0.12);
  ctx.strokeStyle = scene.theme.text;
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.font = `700 ${Math.round(r * 0.85)}px ${scene.font}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(combo), X(x), Y(y) + r * 0.04);
  ctx.restore();
}

function drawApproach(
  ctx: CanvasRenderingContext2D, note: PlaybackNote, t: number, a: number, colour: string,
  X: (v: number) => number, Y: (v: number) => number, r: number, preempt: number,
) {
  const k = Math.max(0, (note.time - t) / preempt);
  ctx.save();
  ctx.globalAlpha = a * 0.9;
  ctx.beginPath();
  ctx.arc(X(note.x), Y(note.y), r * (1 + 3 * k), 0, Math.PI * 2);
  ctx.lineWidth = Math.max(1.5, r * 0.08);
  ctx.strokeStyle = colour;
  ctx.stroke();
  ctx.restore();
}

function trace(ctx: CanvasRenderingContext2D, path: SliderPath, X: (v: number) => number, Y: (v: number) => number) {
  ctx.beginPath();
  for (let i = 0; i < path.xs.length; i++) {
    if (i === 0) ctx.moveTo(X(path.xs[i]), Y(path.ys[i]));
    else ctx.lineTo(X(path.xs[i]), Y(path.ys[i]));
  }
}

function drawSlider(
  ctx: CanvasRenderingContext2D, note: PlaybackNote, path: SliderPath | null, t: number, a: number, colour: string,
  X: (v: number) => number, Y: (v: number) => number, r: number, scene: Scene,
) {
  if (!path || path.xs.length < 2) {
    drawCircle(ctx, note.x, note.y, note.combo, a, colour, X, Y, r, scene);
    return;
  }
  const { theme } = scene;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  trace(ctx, path, X, Y);
  ctx.strokeStyle = theme.text;
  ctx.lineWidth = r * 2;
  ctx.stroke();
  ctx.strokeStyle = faded(colour, 0.3, theme.surface);
  ctx.lineWidth = r * 2 * 0.86;
  ctx.stroke();
  ctx.restore();
  drawRepeats(ctx, note, path, t, a, X, Y, r, theme);
  // the head until it is hit, then the ball and the circle that follows it
  if (t < note.time + FADE_OUT_MS) drawCircle(ctx, note.x, note.y, note.combo, t < note.time ? a : a * fadeAfter(t, note.time), colour, X, Y, r, scene);
  if (t >= note.time && t <= note.end_time) {
    const p = pointAt(path, ballProgress(note, t));
    ctx.save();
    ctx.globalAlpha = a;
    ctx.beginPath();
    ctx.arc(X(p.x), Y(p.y), r * 0.78, 0, Math.PI * 2);
    ctx.fillStyle = colour;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(X(p.x), Y(p.y), r * 2.1, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(1.5, r * 0.08);
    ctx.strokeStyle = theme.text;
    ctx.globalAlpha = a * 0.6;
    ctx.stroke();
    ctx.restore();
  }
}

/** The arrows at a slider's ends while it still has repeats to run there. */
function drawRepeats(
  ctx: CanvasRenderingContext2D, note: PlaybackNote, path: SliderPath, t: number, a: number,
  X: (v: number) => number, Y: (v: number) => number, r: number, theme: ChartTheme,
) {
  const spans = Math.max(1, note.spans);
  if (spans < 2) return;
  const span = (note.end_time - note.time) / spans;
  const run = span > 0 ? Math.max(0, Math.floor((t - note.time) / span)) : 0;
  const n = path.xs.length;
  // the ball turns at the end after runs 0, 2, 4 … and at the head after runs 1, 3 …, the last run excluded
  const atEnd = Array.from({ length: spans - 1 }, (_, i) => i).some((i) => i % 2 === 0 && i >= run);
  const atHead = Array.from({ length: spans - 1 }, (_, i) => i).some((i) => i % 2 === 1 && i >= run);
  const arrow = (x: number, y: number, tx: number, ty: number) => {
    const ang = Math.atan2(ty - y, tx - x);
    const len = r * 0.45;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = theme.text;
    ctx.lineWidth = Math.max(1.5, r * 0.12);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(X(x) + Math.cos(ang - 2.4) * -len, Y(y) + Math.sin(ang - 2.4) * -len);
    ctx.lineTo(X(x) + Math.cos(ang) * len, Y(y) + Math.sin(ang) * len);
    ctx.lineTo(X(x) + Math.cos(ang + 2.4) * -len, Y(y) + Math.sin(ang + 2.4) * -len);
    ctx.stroke();
    ctx.restore();
  };
  if (atEnd) arrow(path.xs[n - 1], path.ys[n - 1], path.xs[n - 2], path.ys[n - 2]);
  if (atHead) arrow(path.xs[0], path.ys[0], path.xs[1], path.ys[1]);
}

function drawSpinner(
  ctx: CanvasRenderingContext2D, note: PlaybackNote, t: number, a: number,
  X: (v: number) => number, Y: (v: number) => number, s: number, theme: ChartTheme,
) {
  const cx = X(256);
  const cy = Y(192);
  const radius = 150 * s;
  const done = Math.max(0, Math.min(1, (t - note.time) / Math.max(1, note.end_time - note.time)));
  ctx.save();
  ctx.globalAlpha = a;
  ctx.lineWidth = Math.max(2, 6 * s);
  ctx.strokeStyle = theme.line;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = C.accent;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, -Math.PI / 2, -Math.PI / 2 + done * Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawCross(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, colour: string, a: number, s: number) {
  ctx.save();
  ctx.globalAlpha = Math.max(0, a);
  ctx.strokeStyle = colour;
  ctx.lineWidth = Math.max(2.5, 7 * s);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x - size, y - size);
  ctx.lineTo(x + size, y + size);
  ctx.moveTo(x + size, y - size);
  ctx.lineTo(x - size, y + size);
  ctx.stroke();
  ctx.restore();
}

function drawCursor(
  ctx: CanvasRenderingContext2D, pb: Playback, t: number,
  X: (v: number) => number, Y: (v: number) => number, r: number, s: number, theme: ChartTheme,
) {
  const f = pb.frames;
  const at = cursorAt(f, t);
  if (!at) return;
  // the trail: the frames of the last moment, fading
  const from = Math.max(0, frameAt(f.t, t - TRAIL_MS));
  const to = frameAt(f.t, t);
  ctx.save();
  ctx.lineCap = "round";
  ctx.strokeStyle = C.accent;
  ctx.lineWidth = Math.max(2, 5 * s);
  let px = X(f.x[from]);
  let py = Y(f.y[from]);
  for (let i = from + 1; i <= to; i++) {
    ctx.globalAlpha = 0.15 + 0.5 * ((i - from) / Math.max(1, to - from));
    ctx.beginPath();
    ctx.moveTo(px, py);
    px = X(f.x[i]);
    py = Y(f.y[i]);
    ctx.lineTo(px, py);
    ctx.stroke();
  }
  ctx.globalAlpha = 0.7;
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(X(at.x), Y(at.y));
  ctx.stroke();
  ctx.restore();
  // the cursor; a ring around it while a key is held
  const pressed = (at.keys & 15) !== 0;
  ctx.save();
  ctx.beginPath();
  ctx.arc(X(at.x), Y(at.y), Math.max(4, r * 0.3), 0, Math.PI * 2);
  ctx.fillStyle = C.accent;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = theme.surface;
  ctx.stroke();
  if (pressed) {
    ctx.beginPath();
    ctx.arc(X(at.x), Y(at.y), Math.max(7, r * 0.55), 0, Math.PI * 2);
    ctx.strokeStyle = C.accent;
    ctx.lineWidth = Math.max(1.5, 3 * s);
    ctx.stroke();
  }
  ctx.restore();
}
