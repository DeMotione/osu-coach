/** Draws one moment of a replay on a canvas (#199): the notes as they were played (with the player's osu! skin when
 * one is chosen, osu! coach's own look otherwise), the judgements and mistakes, the cursor with its trail, the keys
 * pressed (an input overlay at the right edge) and the hit error bar (at the bottom). Everything a frame needs is
 * worked out once in :func:`makeScene`; a frame draws only the notes on screen. The colours are the charts' (canvas
 * can't read CSS variables). */
import { C, INK, RESULT_COLORS, faded, type ChartTheme } from "../charts/palette";
import {
  FADE_OUT_MS,
  JUDGEMENT_MS,
  TRAIL_MS,
  ballProgress,
  cursorAt,
  frameAt,
  noteOpacity,
  pointAt,
  sliderPath,
  type Mistake,
  type Playback,
  type PlaybackNote,
  type SliderPath,
} from "../lib/replay";
import { countUpTo, judgedAt, keyAt, keyPresses, onScreen, type KeyPresses } from "../lib/replayStats";
import { comboColour, rgb, shade, trackColour, type LoadedSkin, type Rgb, type Sprite } from "../lib/skin";

/** osu!'s frame around the 512 × 384 playfield (640 × 480, so notes at the edge still fit), with a column at its
 * right for the keys. */
// a 16:9 screen around osu!'s playfield (512 × 384 in a 640 × 480 frame), the keys at its right edge
export const FRAME_H = 480;
export const FRAME_W = Math.round((FRAME_H * 16) / 9);
const PAD_X = (FRAME_W - 512) / 2;
const PAD_Y = (FRAME_H - 384) / 2;

/** The combo colours of osu! coach's own look: the osu! accents of the charts. */
export const COMBO_COLOURS = [C.accent, C.info, C.purple, C.yellow];
/** A mistake's colour, on the playfield and on the timeline (the `--chart-*` tokens of the same values). */
export const MISTAKE_COLOURS: Record<Mistake["kind"], string> = { miss: C.missRed, slider_break: C.orange, slider_end: C.yellow };

const ERROR_BAR_MS = 3000; // the hits the error bar shows: the last three seconds of real time
const NUMBER_SCALE = 0.8; // a circle's number, of the circle's size (osu!)
const CURSOR_SCALE = 0.7;
const TRAIL_SPRITES = 10; // the skin's cursor trail: at most this many images

interface Hit {
  at: number; // when it was hit (map ms)
  error: number;
  result: number;
}

export interface Scene {
  pb: Playback;
  theme: ChartTheme;
  font: string;
  skin: LoadedSkin | null;
  paths: (SliderPath | null)[];
  bodies: (Path2D | null)[]; // the sliders' bodies in osu!px, made once
  starts: number[]; // the notes' times, ascending (map order)
  reach: number; // the longest a note stays after its time (its length and its fading out)
  keys: KeyPresses[];
  hits: Hit[]; // by the time they were hit
  hitTimes: number[];
  mistakeTimes: number[];
}

/** Everything about the replay a frame needs, worked out once. */
export function makeScene(pb: Playback, theme: ChartTheme, font: string, skin: LoadedSkin | null): Scene {
  const paths = pb.notes.map((n) => (n.kind === "slider" ? sliderPath(n) : null));
  const canPath = typeof Path2D !== "undefined";
  const bodies = paths.map((p) => {
    if (!p || p.xs.length < 2 || !canPath) return null;
    const body = new Path2D();
    body.moveTo(p.xs[0], p.ys[0]);
    for (let i = 1; i < p.xs.length; i++) body.lineTo(p.xs[i], p.ys[i]);
    return body;
  });
  const hits = pb.notes
    .filter((n) => n.error !== null && n.error !== undefined)
    .map((n) => ({ at: n.time + (n.error as number), error: n.error as number, result: n.kind === "circle" ? n.result : 300 }))
    .sort((a, b) => a.at - b.at);
  const longest = pb.notes.reduce((m, n) => Math.max(m, n.end_time - n.time), 0);
  return {
    pb,
    theme,
    font,
    skin,
    paths,
    bodies,
    starts: pb.notes.map((n) => n.time),
    reach: longest + Math.max(FADE_OUT_MS, JUDGEMENT_MS),
    keys: keyPresses(pb.frames),
    hits,
    hitTimes: hits.map((h) => h.at),
    mistakeTimes: pb.mistakes.map((m) => m.time),
  };
}

interface View {
  ctx: CanvasRenderingContext2D;
  s: number; // css px per osu!px
  X: (x: number) => number;
  Y: (y: number) => number;
  r: number; // a circle's radius, css px
  t: number;
}

/** Draw the moment ``t`` (map time, ms) on ``ctx``, ``width`` css px wide (FRAME_W : FRAME_H). */
export function drawReplay(ctx: CanvasRenderingContext2D, scene: Scene, t: number, width: number): void {
  const { pb, theme } = scene;
  const s = width / FRAME_W;
  const v: View = { ctx, s, X: (x) => (x + PAD_X) * s, Y: (y) => (y + PAD_Y) * s, r: pb.radius * s, t };
  ctx.clearRect(0, 0, width, FRAME_H * s);

  // the playfield's edge
  ctx.save();
  ctx.strokeStyle = theme.line;
  ctx.lineWidth = 1;
  ctx.strokeRect(v.X(0) - 0.5, v.Y(0) - 0.5, 512 * s + 1, 384 * s + 1);
  ctx.restore();

  const [lo, hi] = onScreen(scene.starts, scene.reach, pb.preempt, t);
  if (scene.skin?.sprites.followpoint) drawFollowPoints(v, scene, scene.skin, lo, hi);
  // the notes: a later note under an earlier one, as in the game
  for (let i = hi - 1; i >= lo; i--) {
    const note = pb.notes[i];
    const a = noteOpacity(note, t, pb);
    if (a <= 0) continue;
    if (note.kind === "spinner") drawSpinner(v, note, a, theme);
    else if (scene.skin) drawSkinnedNote(v, scene, scene.skin, i, a);
    else drawPlainNote(v, scene, i, a);
  }

  // 100s and 50s where they were judged, mistakes where they happened
  for (let i = lo; i < hi; i++) {
    const note = pb.notes[i];
    if (note.result !== 100 && note.result !== 50) continue;
    const at = judgedAt(note);
    if (t < at || t > at + JUDGEMENT_MS) continue;
    const k = 1 - (t - at) / JUDGEMENT_MS;
    const sprite = scene.skin?.sprites[`hit${note.result}`];
    if (sprite) drawSprite(ctx, sprite, v.X(note.x), v.Y(note.y) - v.r * 1.1, (v.r / 64) * 0.8, k);
    else {
      ctx.save();
      ctx.globalAlpha = k;
      ctx.fillStyle = RESULT_COLORS[note.result];
      ctx.font = `700 ${Math.round(v.r * 0.7)}px ${scene.font}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(note.result), v.X(note.x), v.Y(note.y) - v.r * 1.2);
      ctx.restore();
    }
  }
  for (let i = countUpTo(scene.mistakeTimes, t - JUDGEMENT_MS - 1e-6); i < pb.mistakes.length && pb.mistakes[i].time <= t; i++) {
    const m = pb.mistakes[i];
    drawCross(ctx, v.X(m.x), v.Y(m.y), v.r * (m.kind === "miss" ? 0.6 : 0.45), MISTAKE_COLOURS[m.kind], 1 - (t - m.time) / JUDGEMENT_MS, s);
  }

  drawKeys(v, scene);
  drawErrorBar(v, scene);
  if (scene.skin?.sprites.cursor) drawSkinnedCursor(v, scene, scene.skin);
  else drawCursor(v, pb, theme);
}

const fadeAfter = (t: number, at: number) => Math.max(0, 1 - (t - at) / FADE_OUT_MS);

/** ``sprite`` centred on ``x``, ``y`` at ``k`` css px per skin px. */
function drawSprite(ctx: CanvasRenderingContext2D, sprite: Sprite, x: number, y: number, k: number, a: number, rotation = 0) {
  if (a <= 0) return;
  const w = sprite.w * k;
  const h = sprite.h * k;
  ctx.globalAlpha = Math.min(1, a);
  if (rotation) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.drawImage(sprite.img, -w / 2, -h / 2, w, h);
    ctx.restore();
  } else ctx.drawImage(sprite.img, x - w / 2, y - h / 2, w, h);
  ctx.globalAlpha = 1;
}

// ------------------------------------------------------------------ osu! coach's own look
function drawPlainNote(v: View, scene: Scene, i: number, a: number) {
  const note = scene.pb.notes[i];
  const colour = COMBO_COLOURS[note.colour % COMBO_COLOURS.length];
  const { t } = v;
  if (note.kind === "slider") drawPlainSlider(v, scene, i, a, colour);
  else drawPlainCircle(v, note.x, note.y, note.combo, t < note.time ? a : a * fadeAfter(t, note.time), colour, scene);
  if (t < note.time && !scene.pb.hidden) drawPlainApproach(v, note, a, colour, scene.pb.preempt);
}

function drawPlainCircle(v: View, x: number, y: number, combo: number, a: number, colour: string, scene: Scene) {
  if (a <= 0) return;
  const { ctx, r } = v;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.beginPath();
  ctx.arc(v.X(x), v.Y(y), r * 0.94, 0, Math.PI * 2);
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, r * 0.12);
  ctx.strokeStyle = scene.theme.text;
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.font = `700 ${Math.round(r * 0.85)}px ${scene.font}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(combo), v.X(x), v.Y(y) + r * 0.04);
  ctx.restore();
}

function drawPlainApproach(v: View, note: PlaybackNote, a: number, colour: string, preempt: number) {
  const { ctx, r } = v;
  const k = Math.max(0, (note.time - v.t) / preempt);
  ctx.save();
  ctx.globalAlpha = a * 0.9;
  ctx.beginPath();
  ctx.arc(v.X(note.x), v.Y(note.y), r * (1 + 3 * k), 0, Math.PI * 2);
  ctx.lineWidth = Math.max(1.5, r * 0.08);
  ctx.strokeStyle = colour;
  ctx.stroke();
  ctx.restore();
}

/** A slider's body: ``layers`` strokes over each other (osu!px widths), drawn in osu!px. */
function strokeBody(v: View, body: Path2D, a: number, layers: [string, number][]) {
  const { ctx, s } = v;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.translate(PAD_X * s, PAD_Y * s);
  ctx.scale(s, s);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const [colour, width] of layers) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.stroke(body);
  }
  ctx.restore();
}

function drawPlainSlider(v: View, scene: Scene, i: number, a: number, colour: string) {
  const note = scene.pb.notes[i];
  const path = scene.paths[i];
  const body = scene.bodies[i];
  const { t, r, ctx } = v;
  if (!path || !body) {
    drawPlainCircle(v, note.x, note.y, note.combo, a, colour, scene);
    return;
  }
  const radius = scene.pb.radius;
  strokeBody(v, body, a, [
    [scene.theme.text, radius * 2],
    [faded(colour, 0.3, scene.theme.surface), radius * 2 * 0.86],
  ]);
  drawRepeats(v, note, path, a, (x, y, angle) => arrow(v, x, y, angle, a, scene.theme.text));
  if (t < note.time + FADE_OUT_MS) drawPlainCircle(v, note.x, note.y, note.combo, t < note.time ? a : a * fadeAfter(t, note.time), colour, scene);
  if (t >= note.time && t <= note.end_time) {
    const p = pointAt(path, ballProgress(note, t));
    ctx.save();
    ctx.globalAlpha = a;
    ctx.beginPath();
    ctx.arc(v.X(p.x), v.Y(p.y), r * 0.78, 0, Math.PI * 2);
    ctx.fillStyle = colour;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(v.X(p.x), v.Y(p.y), r * 2.1, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(1.5, r * 0.08);
    ctx.strokeStyle = scene.theme.text;
    ctx.globalAlpha = a * 0.6;
    ctx.stroke();
    ctx.restore();
  }
}

function arrow(v: View, x: number, y: number, angle: number, a: number, colour: string) {
  const { ctx, r } = v;
  const len = r * 0.45;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.strokeStyle = colour;
  ctx.lineWidth = Math.max(1.5, r * 0.12);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(v.X(x) + Math.cos(angle - 2.4) * -len, v.Y(y) + Math.sin(angle - 2.4) * -len);
  ctx.lineTo(v.X(x) + Math.cos(angle) * len, v.Y(y) + Math.sin(angle) * len);
  ctx.lineTo(v.X(x) + Math.cos(angle + 2.4) * -len, v.Y(y) + Math.sin(angle + 2.4) * -len);
  ctx.stroke();
  ctx.restore();
}

/** The arrows at a slider's ends while it still has repeats to run there: ``draw`` at the point, facing back along
 * the path. */
function drawRepeats(v: View, note: PlaybackNote, path: SliderPath, a: number, draw: (x: number, y: number, angle: number) => void) {
  const spans = Math.max(1, note.spans);
  if (spans < 2 || a <= 0) return;
  const span = (note.end_time - note.time) / spans;
  const run = span > 0 ? Math.max(0, Math.floor((v.t - note.time) / span)) : 0;
  const n = path.xs.length;
  // the ball turns at the end after runs 0, 2, 4 … and at the head after runs 1, 3 …, the last run excluded
  let atEnd = false;
  let atHead = false;
  for (let i = run; i < spans - 1; i++) {
    if (i % 2 === 0) atEnd = true;
    else atHead = true;
  }
  if (atEnd) draw(path.xs[n - 1], path.ys[n - 1], Math.atan2(path.ys[n - 2] - path.ys[n - 1], path.xs[n - 2] - path.xs[n - 1]));
  if (atHead) draw(path.xs[0], path.ys[0], Math.atan2(path.ys[1] - path.ys[0], path.xs[1] - path.xs[0]));
}

function drawSpinner(v: View, note: PlaybackNote, a: number, theme: ChartTheme) {
  const { ctx, s } = v;
  const cx = v.X(256);
  const cy = v.Y(192);
  const radius = 150 * s;
  const done = Math.max(0, Math.min(1, (v.t - note.time) / Math.max(1, note.end_time - note.time)));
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

function drawCursor(v: View, pb: Playback, theme: ChartTheme) {
  const { ctx, r, s, t } = v;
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
  let px = v.X(f.x[from]);
  let py = v.Y(f.y[from]);
  for (let i = from + 1; i <= to; i++) {
    ctx.globalAlpha = 0.15 + 0.5 * ((i - from) / Math.max(1, to - from));
    ctx.beginPath();
    ctx.moveTo(px, py);
    px = v.X(f.x[i]);
    py = v.Y(f.y[i]);
    ctx.lineTo(px, py);
    ctx.stroke();
  }
  ctx.globalAlpha = 0.7;
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(v.X(at.x), v.Y(at.y));
  ctx.stroke();
  ctx.restore();
  // the cursor; a ring around it while a key is held
  const pressed = (at.keys & 15) !== 0;
  ctx.save();
  ctx.beginPath();
  ctx.arc(v.X(at.x), v.Y(at.y), Math.max(4, r * 0.3), 0, Math.PI * 2);
  ctx.fillStyle = C.accent;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = theme.surface;
  ctx.stroke();
  if (pressed) {
    ctx.beginPath();
    ctx.arc(v.X(at.x), v.Y(at.y), Math.max(7, r * 0.55), 0, Math.PI * 2);
    ctx.strokeStyle = C.accent;
    ctx.lineWidth = Math.max(1.5, 3 * s);
    ctx.stroke();
  }
  ctx.restore();
}

// ------------------------------------------------------------------ the player's skin
/** A circle of the skin: its image tinted the combo's colour, the overlay and the number over it (or the number over
 * the overlay, as the skin says). ``grow``: how much bigger it is drawn (a hit circle grows as it fades). */
function skinCircle(v: View, skin: LoadedSkin, note: PlaybackNote, colour: Rgb, a: number, grow: number, head: boolean, number: boolean) {
  const { ctx } = v;
  const k = (v.r / 64) * grow;
  const x = v.X(note.x);
  const y = v.Y(note.y);
  const start = head && skin.sprites.sliderstartcircle;
  const base = skin.tinted(start ? "sliderstartcircle" : "hitcircle", colour);
  const overlay = skin.sprites[start && skin.sprites.sliderstartcircleoverlay ? "sliderstartcircleoverlay" : "hitcircleoverlay"];
  if (base) drawSprite(ctx, base, x, y, k, a);
  if (skin.ini.overlay_above_number) {
    if (number) skinNumber(v, skin, note.combo, x, y, k, a);
    if (overlay) drawSprite(ctx, overlay, x, y, k, a);
  } else {
    if (overlay) drawSprite(ctx, overlay, x, y, k, a);
    if (number) skinNumber(v, skin, note.combo, x, y, k, a);
  }
}

function skinNumber(v: View, skin: LoadedSkin, n: number, x: number, y: number, k: number, a: number) {
  const digits = String(n).split("").map((d) => skin.sprites[`default-${d}`]);
  if (digits.some((d) => !d)) {
    const { ctx } = v;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = "#fff";
    ctx.font = `700 ${Math.round(v.r * 0.85)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(n), x, y);
    ctx.restore();
    return;
  }
  const kk = k * NUMBER_SCALE;
  const overlap = skin.ini.hit_circle_overlap * kk;
  const widths = digits.map((d) => (d as Sprite).w * kk);
  let left = x - (widths.reduce((m, w) => m + w, 0) - overlap * (digits.length - 1)) / 2;
  digits.forEach((d, i) => {
    drawSprite(v.ctx, d as Sprite, left + widths[i] / 2, y, kk, a);
    left += widths[i] - overlap;
  });
}

function drawSkinnedNote(v: View, scene: Scene, skin: LoadedSkin, i: number, a: number) {
  const note = scene.pb.notes[i];
  const colour = comboColour(skin, note.colour);
  const { t } = v;
  const after = t >= note.time;
  const hit = note.head_hit;
  if (note.kind === "slider") drawSkinnedSlider(v, scene, skin, i, a, colour);
  else if (!after) skinCircle(v, skin, note, colour, a, 1, false, true);
  else if (hit) skinCircle(v, skin, note, colour, a * fadeAfter(t, note.time), 1 + 0.4 * (1 - fadeAfter(t, note.time)), false, false);
  else skinCircle(v, skin, note, colour, a * fadeAfter(t, note.time), 1, false, true);
  if (t < note.time && !scene.pb.hidden) {
    const approach = skin.tinted("approachcircle", colour);
    const k = Math.max(0, (note.time - t) / scene.pb.preempt);
    if (approach) drawSprite(v.ctx, approach, v.X(note.x), v.Y(note.y), (v.r / 64) * (1 + 3 * k), a * 0.9);
    else drawPlainApproach(v, note, a, rgb(colour), scene.pb.preempt);
  }
}

function drawSkinnedSlider(v: View, scene: Scene, skin: LoadedSkin, i: number, a: number, colour: Rgb) {
  const note = scene.pb.notes[i];
  const path = scene.paths[i];
  const body = scene.bodies[i];
  const { t, ctx } = v;
  if (path && body) {
    const radius = scene.pb.radius;
    const track = trackColour(skin, colour);
    strokeBody(v, body, a * 0.9, [
      [rgb(skin.ini.slider_border), radius * 2],
      [rgb(shade(track, 0.55)), radius * 2 * 0.84],
      [rgb(shade(track, 0.75)), radius * 2 * 0.6],
      [rgb(shade(track, 0.9)), radius * 2 * 0.3],
    ]);
    const reverse = skin.sprites.reversearrow;
    drawRepeats(v, note, path, a, (x, y, angle) =>
      reverse ? drawSprite(ctx, reverse, v.X(x), v.Y(y), v.r / 64, a, angle) : arrow(v, x, y, angle, a, "#fff"),
    );
  }
  if (t < note.time + FADE_OUT_MS) {
    const fade = t < note.time ? a : a * fadeAfter(t, note.time);
    skinCircle(v, skin, note, colour, fade, t < note.time || !note.head_hit ? 1 : 1 + 0.4 * (1 - fadeAfter(t, note.time)), true, t < note.time);
  }
  if (path && t >= note.time && t <= note.end_time) {
    const p = pointAt(path, ballProgress(note, t));
    const ahead = pointAt(path, Math.min(1, ballProgress(note, t) + 0.01));
    const angle = Math.atan2(ahead.y - p.y, ahead.x - p.x);
    const ballColour = skin.ini.allow_slider_ball_tint ? colour : (skin.ini.slider_ball as Rgb | null);
    const ball = ballColour ? skin.tinted("sliderb", ballColour) : skin.sprites.sliderb;
    if (ball) drawSprite(ctx, ball, v.X(p.x), v.Y(p.y), v.r / 64, a, angle);
    const follow = skin.sprites.sliderfollowcircle;
    if (follow) drawSprite(ctx, follow, v.X(p.x), v.Y(p.y), v.r / 64, a);
  }
}

/** The dots from a note to the next of its combo, shown as the next one appears (osu!'s follow points). */
function drawFollowPoints(v: View, scene: Scene, skin: LoadedSkin, lo: number, hi: number) {
  const sprite = skin.sprites.followpoint as Sprite;
  const { pb } = scene;
  const { t } = v;
  for (let i = Math.max(1, lo); i < hi; i++) {
    const next = pb.notes[i];
    const prev = pb.notes[i - 1];
    if (next.combo === 1 || next.kind === "spinner" || prev.kind === "spinner") continue;
    if (t < next.time - pb.preempt || t > next.time) continue;
    const path = scene.paths[i - 1];
    const from = path && path.xs.length ? pointAt(path, prev.spans % 2 === 1 ? 1 : 0) : { x: prev.x, y: prev.y };
    const dx = next.x - from.x;
    const dy = next.y - from.y;
    const dist = Math.hypot(dx, dy);
    if (dist < pb.radius * 2.5) continue;
    const angle = Math.atan2(dy, dx);
    const a = Math.min(1, (t - (next.time - pb.preempt)) / Math.max(1, pb.fade_in)) * Math.min(1, (next.time - t) / 200);
    for (let d = pb.radius * 1.5; d < dist - pb.radius * 1.2; d += 32) {
      drawSprite(v.ctx, sprite, v.X(from.x + (dx * d) / dist), v.Y(from.y + (dy * d) / dist), v.r / 64, a, angle);
    }
  }
}

function drawSkinnedCursor(v: View, scene: Scene, skin: LoadedSkin) {
  const { ctx, s, t } = v;
  const f = scene.pb.frames;
  const at = cursorAt(f, t);
  if (!at) return;
  const k = s * CURSOR_SCALE;
  const trail = skin.sprites.cursortrail;
  if (trail) {
    const from = Math.max(0, frameAt(f.t, t - TRAIL_MS * 1.5));
    const to = frameAt(f.t, t);
    const step = Math.max(1, Math.ceil((to - from) / TRAIL_SPRITES));
    for (let i = from; i <= to; i += step) drawSprite(ctx, trail, v.X(f.x[i]), v.Y(f.y[i]), k, 0.25 + 0.6 * ((i - from) / Math.max(1, to - from)));
  }
  const cursor = skin.sprites.cursor as Sprite;
  const grow = skin.ini.cursor_expand && (at.keys & 15) !== 0 ? 1.25 : 1;
  const turn = skin.ini.cursor_rotate ? ((t / 10_000) * Math.PI * 2) % (Math.PI * 2) : 0;
  const x = v.X(at.x);
  const y = v.Y(at.y);
  if (skin.ini.cursor_centre) drawSprite(ctx, cursor, x, y, k * grow, 1, turn);
  else drawSprite(ctx, cursor, x + (cursor.w * k * grow) / 2, y + (cursor.h * k * grow) / 2, k * grow, 1);
  const middle = skin.sprites.cursormiddle;
  if (middle) drawSprite(ctx, middle, x, y, k, 1);
}

// ------------------------------------------------------------------ the input overlay and the hit error bar
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const KEY = 42; // a key's box, frame px
const KEY_GAP = 8;

/** The keys at the right edge, side by side and in the middle of its height: each lit while held, and how many times
 * it was pressed so far under it. */
function drawKeys(v: View, scene: Scene) {
  const { ctx, s, t } = v;
  const { theme } = scene;
  const keys = scene.keys;
  const left = FRAME_W - 24 - keys.length * KEY - (keys.length - 1) * KEY_GAP;
  const top = FRAME_H / 2 - KEY / 2;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  keys.forEach((p, k) => {
    const x = (left + k * (KEY + KEY_GAP)) * s;
    const { count, held } = keyAt(p, t);
    roundRect(ctx, x, top * s, KEY * s, KEY * s, 4 * s);
    ctx.fillStyle = held ? C.accent : theme.surface;
    ctx.fill();
    ctx.strokeStyle = held ? C.accent : theme.text;
    ctx.lineWidth = Math.max(1, 1.5 * s);
    ctx.stroke();
    ctx.font = `700 ${Math.max(9, Math.round(16 * s))}px ${scene.font}`;
    ctx.fillStyle = held ? INK : theme.text;
    ctx.fillText(p.key, x + (KEY * s) / 2, (top + KEY / 2) * s);
    ctx.font = `600 ${Math.max(9, Math.round(14 * s))}px ${scene.font}`;
    ctx.fillStyle = theme.muted;
    ctx.fillText(String(count), x + (KEY * s) / 2, (top + KEY + 16) * s);
  });
  ctx.restore();
}

/** Under the playfield: the hit windows (300 in the middle, then 100, then 50) and a tick for each hit of the last
 * seconds at how early (left) or late (right) it was, the latest brightest; an arrow at their average. */
function drawErrorBar(v: View, scene: Scene) {
  const { ctx, s, t } = v;
  const { pb } = scene;
  const half = 120;
  const cx = FRAME_W / 2;
  const y = 384 + PAD_Y + 26;
  const X = (e: number) => (cx + (Math.max(-pb.hit50, Math.min(pb.hit50, e)) / pb.hit50) * half) * s;
  ctx.save();
  for (const [w, colour] of [
    [pb.hit50, RESULT_COLORS[50]],
    [pb.hit100, RESULT_COLORS[100]],
    [pb.hit300, RESULT_COLORS[300]],
  ] as [number, string][]) {
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = colour;
    ctx.fillRect(X(-w), (y - 2) * s, X(w) - X(-w), 4 * s);
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = scene.theme.text;
  ctx.fillRect(cx * s - 1, (y - 9) * s, 2, 18 * s);
  const window = ERROR_BAR_MS * pb.rate;
  const to = countUpTo(scene.hitTimes, t);
  let sum = 0;
  let n = 0;
  for (let i = to - 1; i >= 0 && scene.hits[i].at >= t - window; i--) {
    const h = scene.hits[i];
    ctx.globalAlpha = 0.25 + 0.75 * (1 - (t - h.at) / window);
    ctx.fillStyle = RESULT_COLORS[h.result] ?? RESULT_COLORS[300];
    ctx.fillRect(X(h.error) - 1, (y - 8) * s, 2, 16 * s);
    if (n < 10) {
      sum += h.error;
      n++;
    }
  }
  if (n) {
    const ax = X(sum / n);
    ctx.globalAlpha = 1;
    ctx.fillStyle = scene.theme.text;
    ctx.beginPath();
    ctx.moveTo(ax, (y - 10) * s);
    ctx.lineTo(ax - 5 * s, (y - 17) * s);
    ctx.lineTo(ax + 5 * s, (y - 17) * s);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}
