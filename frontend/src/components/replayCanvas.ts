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
  ballAngle,
  ballProgress,
  cursorAt,
  cursorTravel,
  noteOpacity,
  pointAt,
  sliderBall,
  sliderPath,
  trailDots,
  type Mistake,
  type Playback,
  type PlaybackNote,
  type SliderPath,
} from "../lib/replay";
import { countUpTo, judgedAt, keyAt, keyPresses, onScreen, type KeyPresses } from "../lib/replayStats";
import { comboColour, rgb, trackColour, type LoadedSkin, type Rgb, type Sprite } from "../lib/skin";

/** osu!'s frame around the 512 × 384 playfield (640 × 480, so notes at the edge still fit), with a column at its
 * right for the keys. */
// a 16:9 screen around osu!'s playfield (512 × 384 in a 640 × 480 frame), the keys at its right edge
export const FRAME_H = 480;
export const FRAME_W = Math.round((FRAME_H * 16) / 9);
const PAD_Y = (FRAME_H - 384) / 2;

/** The combo colours of osu! coach's own look: the osu! accents of the charts. */
export const COMBO_COLOURS = [C.accent, C.info, C.purple, C.yellow];
/** A mistake's colour, on the playfield and on the timeline (the `--chart-*` tokens of the same values). */
export const MISTAKE_COLOURS: Record<Mistake["kind"], string> = { miss: C.missRed, slider_break: C.orange, slider_end: C.yellow };

const ERROR_BAR_MS = 3000; // the hits the error bar shows: the last three seconds of real time
const NUMBER_SCALE = 0.8; // a circle's number, of the circle's size (osu!)
const CURSOR_SCALE = 0.7;
const TRAIL_SPACING = 2; // osu!px between the dots of the cursor's trail: a line, however fast it moves
const TRAIL_SPRITE_SPACING = [1.5, 4]; // a skin's: an eighth of its image, within these
const TRAIL_OVERLAP = 3; // dots lying over each other: each is fainter, so together they are as strong as they should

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
  boxes: (Box | null)[]; // and the boxes round them
  images: Map<number, BodyImage>; // the skinned bodies on screen, by note
  starts: number[]; // the notes' times, ascending (map order)
  reach: number; // the longest a note stays after its time (its length and its fading out)
  travel: number[]; // how far the cursor had moved at each frame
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
  const boxes = paths.map((p) => {
    if (!p || !p.xs.length) return null;
    const r = pb.radius + 2;
    return { x0: Math.min(...p.xs) - r, y0: Math.min(...p.ys) - r, x1: Math.max(...p.xs) + r, y1: Math.max(...p.ys) + r };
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
    boxes,
    images: new Map(),
    starts: pb.notes.map((n) => n.time),
    reach: longest + Math.max(FADE_OUT_MS, JUDGEMENT_MS),
    travel: cursorTravel(pb.frames),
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
  fw: number; // the frame's width, osu!px (FRAME_W, or wider on a wider screen)
  padX: number; // the playfield's left edge in it
}

/** Draw the moment ``t`` (map time, ms) on ``ctx``, ``width`` css px wide and ``height`` high (FRAME_W : FRAME_H when
 * not given; a full screen of another shape: the frame as high, as wide as the screen, the playfield in its middle and
 * the keys at its right edge, as in the game). */
export function drawReplay(ctx: CanvasRenderingContext2D, scene: Scene, t: number, width: number, height?: number): void {
  const { pb, theme } = scene;
  // as high as the screen when it is wider than 16:9, else as wide (and in the middle of a taller one)
  const s = height ? Math.min(height / FRAME_H, width / FRAME_W) : width / FRAME_W;
  const fw = Math.max(FRAME_W, width / s);
  const padX = (fw - 512) / 2;
  const v: View = { ctx, s, X: (x) => (x + padX) * s, Y: (y) => (y + PAD_Y) * s, r: pb.radius * s, t, fw, padX };
  ctx.clearRect(0, 0, width, height ?? FRAME_H * s);
  ctx.save();
  if (height && height > FRAME_H * s) ctx.translate(0, (height - FRAME_H * s) / 2);

  // where the notes can be: osu!'s playfield (512 × 384) is where their centres are, so a circle at its edge reaches
  // a radius past it; the border goes round the circles, as far as the screen
  const reach = pb.radius;
  const left = Math.max(-padX, -reach);
  const top = Math.max(-PAD_Y, -reach);
  ctx.save();
  ctx.strokeStyle = theme.line;
  ctx.lineWidth = 1;
  ctx.strokeRect(v.X(left) + 0.5, v.Y(top) + 0.5, (512 - 2 * left) * s - 1, (384 - 2 * top) * s - 1);
  ctx.restore();

  const [lo, hi] = onScreen(scene.starts, scene.reach, pb.preempt, t);
  if (scene.skin?.sprites.followpoint) drawFollowPoints(v, scene, scene.skin, lo, hi);
  // the notes: a later note under an earlier one, as in the game
  for (let i = hi - 1; i >= lo; i--) {
    const note = pb.notes[i];
    const a = noteOpacity(note, t, pb);
    if (a <= 0 && !(note.kind === "slider" && sliderBall(note, t).ball > 0)) continue; // Hidden: the ball stays
    if (note.kind === "spinner") drawSpinner(v, note, a, theme);
    else if (scene.skin) drawSkinnedNote(v, scene, scene.skin, i, a);
    else drawPlainNote(v, scene, i, a);
  }

  dropImages(scene, lo, hi);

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
  else drawCursor(v, scene, theme);
  ctx.restore();
}

/** How opaque a slider's head is, the slider being ``a``: with Hidden it is gone by its time, as a circle is. */
const headOpacity = (note: PlaybackNote, t: number, pb: Playback, a: number) =>
  pb.hidden ? noteOpacity({ ...note, kind: "circle" }, t, pb) : t < note.time ? a : a * fadeAfter(t, note.time);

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
function strokeBody(ctx: CanvasRenderingContext2D, v: View, body: Path2D, a: number, layers: [string, number][]) {
  const { s } = v;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.translate(v.padX * s, PAD_Y * s);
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

/** A slider's box, osu!px (its path and a radius round it). */
interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** A slider's body drawn, for a canvas of the size and transform ``at``: its image and where it goes, device px. */
interface BodyImage {
  at: string;
  canvas: HTMLCanvasElement;
  x: number;
  y: number;
}

/** Slider ``i``'s body, ``a`` opaque. It is drawn whole on an image of its own and laid on at once (its rings mustn't
 * add up: the border would shine through a fading slider); the image is kept while the slider is on screen, as only its
 * opacity changes: a dozen wide strokes for each slider on every frame were most of the drawing. ``layers``: see
 * :func:`strokeBody`. */
function drawBodyImage(v: View, scene: Scene, i: number, body: Path2D, a: number, layers: () => [string, number][]) {
  const { ctx } = v;
  if (a <= 0) return;
  const m = ctx.getTransform();
  const at = [ctx.canvas.width, ctx.canvas.height, m.a, m.e, m.f, v.s, v.padX].join();
  let image = scene.images.get(i);
  if (image?.at !== at) {
    const made = bodyImage(v, scene.boxes[i], m, at, body, layers());
    if (made === "off screen") return;
    if (!made) {
      strokeBody(ctx, v, body, a, layers());
      return;
    }
    scene.images.set(i, (image = made));
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = a;
  ctx.drawImage(image.canvas, image.x, image.y);
  ctx.restore();
}

/** The body drawn on an image as big as the part of it on the canvas (null: this browser has no canvas for it). */
function bodyImage(v: View, b: Box | null, m: DOMMatrix, at: string, body: Path2D, layers: [string, number][]): BodyImage | "off screen" | null {
  if (!b || typeof document === "undefined") return null;
  const x = Math.max(0, Math.floor(m.a * v.X(b.x0) + m.e) - 2);
  const y = Math.max(0, Math.floor(m.d * v.Y(b.y0) + m.f) - 2);
  const w = Math.min(v.ctx.canvas.width, Math.ceil(m.a * v.X(b.x1) + m.e) + 2) - x;
  const h = Math.min(v.ctx.canvas.height, Math.ceil(m.d * v.Y(b.y1) + m.f) + 2) - y;
  if (w <= 0 || h <= 0) return "off screen";
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.setTransform(m.a, m.b, m.c, m.d, m.e - x, m.f - y);
  strokeBody(ctx, v, body, 1, layers);
  return { at, canvas, x, y };
}

/** Let go of the bodies of the notes no longer on screen (outside ``lo``–``hi``). */
function dropImages(scene: Scene, lo: number, hi: number) {
  for (const [i, image] of scene.images) {
    if (i >= lo && i < hi) continue;
    image.canvas.width = 0; // its memory now, not when the browser gets round to it
    scene.images.delete(i);
  }
}

// osu!'s slider body (stable's renderer, as lazer's legacy skins draw it): from its edge inwards a faint shadow, the
// border, then the track colour from a little darker at the edge to lighter in the middle, the body 70 % opaque
const BODY_SHADOW = 1 - 59 / 64; // of the radius, from the edge
const BODY_BORDER = 0.128;
const BODY_STEPS = 10;
export const BODY_OPACITY = 0.7;

/** The rings of a skin's slider body, widest first: [colour, width of the body's 2 radii]. */
export function legacyBody(track: Rgb, border: Rgb): [string, number][] {
  const outer = track.map((c) => c / 1.1);
  const inner = track.map((c) => Math.min(255, c * 1.125 + 255 * 0.25));
  const rings: [string, number][] = [
    ["rgba(0,0,0,0.25)", 2],
    [rgb(border), 2 * (1 - BODY_SHADOW)],
  ];
  for (let i = 0; i < BODY_STEPS; i++) {
    const k = i / BODY_STEPS; // 0 at the border, towards 1 in the middle
    const p = BODY_BORDER + (1 - BODY_BORDER) * k;
    rings.push([rgb(outer.map((o, c) => Math.round(o + (inner[c] - o) * k))), 2 * (1 - p)]);
  }
  return rings;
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
  drawBodyImage(v, scene, i, body, a, () => [
    [scene.theme.text, radius * 2],
    [faded(colour, 0.3, scene.theme.surface), radius * 2 * 0.86],
  ]);
  drawRepeats(v, note, path, a, (x, y, angle) => arrow(v, x, y, angle, a, scene.theme.text));
  if (t < note.time + FADE_OUT_MS) drawPlainCircle(v, note.x, note.y, note.combo, headOpacity(note, t, scene.pb, a), colour, scene);
  const { ball, ring, size } = sliderBall(note, t);
  if (ball > 0) {
    const p = pointAt(path, ballProgress(note, t));
    ctx.save();
    ctx.globalAlpha = ball;
    ctx.beginPath();
    ctx.arc(v.X(p.x), v.Y(p.y), r * 0.78, 0, Math.PI * 2);
    ctx.fillStyle = colour;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(v.X(p.x), v.Y(p.y), r * 2.1 * size, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(1.5, r * 0.08);
    ctx.strokeStyle = scene.theme.text;
    ctx.globalAlpha = ring * 0.6;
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

/** How opaque one dot of the trail is, for the trail there to be ``strength`` strong. */
const dotOpacity = (strength: number) => 1 - (1 - strength) ** (1 / TRAIL_OVERLAP);

function drawCursor(v: View, scene: Scene, theme: ChartTheme) {
  const { ctx, r, s, t } = v;
  const f = scene.pb.frames;
  const at = cursorAt(f, t);
  if (!at) return;
  // the trail: the cursor's way over the last moment, fading
  ctx.save();
  ctx.fillStyle = C.accent;
  for (const d of trailDots(f, scene.travel, t, TRAIL_MS, TRAIL_SPACING)) {
    ctx.globalAlpha = dotOpacity(0.9 * (1 - d.age));
    ctx.beginPath();
    ctx.arc(v.X(d.x), v.Y(d.y), Math.max(1, 2.5 * s), 0, Math.PI * 2);
    ctx.fill();
  }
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
    drawBodyImage(v, scene, i, body, a * BODY_OPACITY, () =>
      legacyBody(trackColour(skin, colour), skin.ini.slider_border as Rgb).map(([c, w]): [string, number] => [c, w * radius]),
    );
    const reverse = skin.sprites.reversearrow;
    drawRepeats(v, note, path, a, (x, y, angle) =>
      reverse ? drawSprite(ctx, reverse, v.X(x), v.Y(y), v.r / 64, a, angle) : arrow(v, x, y, angle, a, "#fff"),
    );
  }
  if (t < note.time + FADE_OUT_MS) {
    const fade = headOpacity(note, t, scene.pb, a);
    skinCircle(v, skin, note, colour, fade, t < note.time || !note.head_hit ? 1 : 1 + 0.4 * (1 - fadeAfter(t, note.time)), true, t < note.time);
  }
  const { ball: rolling, ring, size } = sliderBall(note, t);
  if (path && rolling > 0) {
    const p = pointAt(path, ballProgress(note, t));
    const angle = ballAngle(note, path, t);
    const ballColour = skin.ini.allow_slider_ball_tint ? colour : (skin.ini.slider_ball as Rgb | null);
    const ball = ballColour ? skin.tinted("sliderb", ballColour) : skin.sprites.sliderb;
    if (ball) drawSprite(ctx, ball, v.X(p.x), v.Y(p.y), v.r / 64, rolling, angle);
    const follow = skin.sprites.sliderfollowcircle;
    if (follow) drawSprite(ctx, follow, v.X(p.x), v.Y(p.y), (v.r / 64) * size, ring);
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
    const [least, most] = TRAIL_SPRITE_SPACING;
    const spacing = Math.min(most, Math.max(least, (trail.w * CURSOR_SCALE) / 8));
    for (const d of trailDots(f, scene.travel, t, TRAIL_MS * 1.5, spacing)) drawSprite(ctx, trail, v.X(d.x), v.Y(d.y), k, dotOpacity(0.85 * (1 - d.age)));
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
const KEY_TOP = 300; // the keys' boxes, lower right
const LANE_TOP = 70; // each key's presses rise from its box up to here
const LANE_GAP = 6;
const KEY_HISTORY_MS = 1000; // how far back the presses go: a second of real time

/** The keys at the lower right, side by side: each lit while held, how many times it was pressed so far under it,
 * and over it its presses of the last second rising from it, each as long as the key was held, fading as it gets
 * older. */
function drawKeys(v: View, scene: Scene) {
  const { ctx, s, t } = v;
  const { theme } = scene;
  const keys = scene.keys;
  const left = v.fw - 24 - keys.length * KEY - (keys.length - 1) * KEY_GAP;
  const top = KEY_TOP;
  const laneBottom = top - LANE_GAP;
  const lane = laneBottom - LANE_TOP;
  const window = KEY_HISTORY_MS * scene.pb.rate;
  const inset = KEY * 0.16;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  keys.forEach((p, k) => {
    const x = (left + k * (KEY + KEY_GAP)) * s;
    // the presses: newest at the bottom, a block from when the key went down to when it came up (now while held)
    ctx.fillStyle = theme.text;
    for (let i = countUpTo(p.down, t) - 1; i >= 0 && p.up[i] >= t - window; i--) {
      const from = laneBottom - Math.min(lane, ((t - p.down[i]) / window) * lane);
      const to = laneBottom - Math.max(0, ((t - Math.min(t, p.up[i])) / window) * lane);
      const age = (laneBottom - to) / lane; // 0 just let go (or held), 1 at the top
      ctx.globalAlpha = 0.85 - 0.65 * age;
      roundRect(ctx, x + inset * s, from * s, (KEY - 2 * inset) * s, Math.max(3, to - from) * s, 3 * s);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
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
  const cx = v.fw / 2;
  const y = FRAME_H - 12; // at the bottom of the screen, as in the game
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
