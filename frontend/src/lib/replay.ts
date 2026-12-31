/** The replay player's arithmetic (#199): where the cursor and a slider's ball are at a moment, how visible a note
 * is, and the mistakes before / after a moment. Times are the map's (ms), positions osu!px. */
import type { Schemas } from "../api/client";

/** What the player draws (where the map's background comes from is the loader's business). */
export type Playback = Omit<Schemas["Playback"], "set_id" | "background" | "audio" | "audio_download">;
export type PlaybackNote = Schemas["PlaybackNote"];
export type Mistake = Schemas["PlaybackMistake"];

/** The play's speeds the player offers, of the play's own (DT's 1.5 already in). */
export const SPEEDS = [0.25, 0.5, 0.75, 1, 1.5, 2] as const;
/** How long a judgement (✕, 100, 50) stays on the playfield, ms of map time. */
export const JUDGEMENT_MS = 600;
/** How long a hit note takes to fade out, ms. */
export const FADE_OUT_MS = 150;
/** The cursor's trail, ms. */
export const TRAIL_MS = 120;

/** The index of the last frame at or before ``t`` (-1 before the first). */
export function frameAt(times: readonly number[], t: number): number {
  let lo = 0;
  let hi = times.length - 1;
  if (hi < 0 || t < times[0]) return -1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** The cursor at ``t``, between the two frames around it; the keys held are the earlier frame's. */
export function cursorAt(f: Schemas["PlaybackFrames"], t: number): { x: number; y: number; keys: number } | null {
  const i = frameAt(f.t, t);
  if (i < 0) return f.t.length ? { x: f.x[0], y: f.y[0], keys: f.keys[0] } : null;
  const j = Math.min(i + 1, f.t.length - 1);
  const span = f.t[j] - f.t[i];
  const k = span > 0 ? Math.min(1, (t - f.t[i]) / span) : 0;
  return { x: f.x[i] + (f.x[j] - f.x[i]) * k, y: f.y[i] + (f.y[j] - f.y[i]) * k, keys: f.keys[i] };
}

/** A point the cursor passed, and how long ago: 0 now, 1 the oldest shown. */
export interface Passed {
  x: number;
  y: number;
  age: number;
}

/** The cursor's way over the last ``ms``: from where it was then, through the frames since, to where it is at ``t``.
 * Both ends lie between two frames: osu! saves only some 60 a second, and a trail from frame to frame moves in steps. */
export function cursorPath(f: Schemas["PlaybackFrames"], t: number, ms: number): Passed[] {
  const now = cursorAt(f, t);
  if (!now) return [];
  const since = Math.max(f.t[0], t - ms);
  const then = cursorAt(f, since);
  const out: Passed[] = then && since < t ? [{ x: then.x, y: then.y, age: Math.min(1, (t - since) / ms) }] : [];
  for (let i = Math.max(0, frameAt(f.t, since) + 1); i < f.t.length && f.t[i] < t; i++) out.push({ x: f.x[i], y: f.y[i], age: (t - f.t[i]) / ms });
  out.push({ x: now.x, y: now.y, age: 0 });
  return out;
}

/** How far the cursor has moved up to each frame, osu!px (made once per replay, for {@link trailDots}). */
export function cursorTravel(f: Schemas["PlaybackFrames"]): number[] {
  const out: number[] = [];
  for (let i = 0; i < f.t.length; i++) out.push(i ? out[i - 1] + Math.hypot(f.x[i] - f.x[i - 1], f.y[i] - f.y[i - 1]) : 0);
  return out;
}

/** The dots of the cursor's trail, oldest first: one every ``spacing`` osu!px of its way, whatever its speed. A dot
 * stays where it is until it is gone (they are counted from the replay's start), so the trail doesn't shimmer. */
export function trailDots(f: Schemas["PlaybackFrames"], travel: readonly number[], t: number, ms: number, spacing: number): Passed[] {
  const path = cursorPath(f, t, ms);
  if (path.length < 2) return [];
  const i = Math.max(0, frameAt(f.t, Math.max(f.t[0], t - ms)));
  let gone = travel[i] + Math.hypot(path[0].x - f.x[i], path[0].y - f.y[i]);
  const dots: Passed[] = [];
  for (let k = 1; k < path.length; k++) {
    const [a, b] = [path[k - 1], path[k]];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    for (let n = Math.floor(gone / spacing) + 1; n * spacing <= gone + length; n++) {
      const s = (n * spacing - gone) / length;
      dots.push({ x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s, age: a.age + (b.age - a.age) * s });
    }
    gone += length;
  }
  return dots;
}

/** The keys held at ``t`` by name (stable's K1 / K2 hold M1 / M2 as well: they show as K). */
export function keysHeld(bits: number): { k1: boolean; k2: boolean; m1: boolean; m2: boolean } {
  const k1 = (bits & 4) !== 0;
  const k2 = (bits & 8) !== 0;
  return { k1, k2, m1: (bits & 1) !== 0 && !k1, m2: (bits & 2) !== 0 && !k2 };
}

/** A slider's path with the length along it to each point, made once per slider. */
export interface SliderPath {
  xs: number[];
  ys: number[];
  along: number[];
}

export function sliderPath(note: PlaybackNote): SliderPath {
  const xs: number[] = [];
  const ys: number[] = [];
  const along: number[] = [];
  for (let i = 0; i + 1 < note.path.length; i += 2) {
    const x = note.path[i];
    const y = note.path[i + 1];
    along.push(xs.length ? along[along.length - 1] + Math.hypot(x - xs[xs.length - 1], y - ys[ys.length - 1]) : 0);
    xs.push(x);
    ys.push(y);
  }
  return { xs, ys, along };
}

/** The point at ``progress`` (0 head, 1 end) of a path. */
export function pointAt(p: SliderPath, progress: number): { x: number; y: number } {
  const n = p.xs.length;
  if (n === 0) return { x: 0, y: 0 };
  const total = p.along[n - 1];
  const want = Math.max(0, Math.min(1, progress)) * total;
  let i = 1;
  while (i < n - 1 && p.along[i] < want) i++;
  const seg = p.along[i] - p.along[i - 1];
  const k = seg > 0 ? (want - p.along[i - 1]) / seg : 0;
  return { x: p.xs[i - 1] + (p.xs[i] - p.xs[i - 1]) * k, y: p.ys[i - 1] + (p.ys[i] - p.ys[i - 1]) * k };
}

/** Where a slider's ball is along its path at ``t`` (0–1, back and forth over its repeats). */
export function ballProgress(note: PlaybackNote, t: number): number {
  const spans = Math.max(1, note.spans);
  const span = (note.end_time - note.time) / spans;
  if (span <= 0) return 0;
  const p = Math.max(0, Math.min(spans, (t - note.time) / span));
  const run = Math.min(spans - 1, Math.floor(p));
  const frac = p >= spans ? 1 : p - run;
  return run % 2 === 1 ? 1 - frac : frac;
}

const TURN_PX = 4; // the ball faces along this much of the path either side of it

/** Which way a slider's ball faces at ``t`` (radians): the way it rolls, so it turns round at a repeat. */
export function ballAngle(note: PlaybackNote, p: SliderPath, t: number): number {
  const total = p.along[p.along.length - 1] ?? 0;
  if (total <= 0) return 0;
  const at = ballProgress(note, t);
  const d = Math.min(0.5, TURN_PX / total);
  const a = pointAt(p, Math.max(0, at - d));
  const b = pointAt(p, Math.min(1, at + d));
  const spans = Math.max(1, note.spans);
  const run = Math.min(spans - 1, Math.max(0, Math.floor(((t - note.time) / Math.max(1e-6, note.end_time - note.time)) * spans)));
  return run % 2 === 1 ? Math.atan2(a.y - b.y, a.x - b.x) : Math.atan2(b.y - a.y, b.x - a.x);
}

const FOLLOW_IN_MS = 60;
const FOLLOW_GROW_MS = 180;

/** A slider's ball and the ring round it at ``t``: how opaque each is, and the ring's size (1: full). The ring opens
 * as the ball starts and closes after it stops, as in the game; shown and hidden at once, they flicker on short
 * sliders. Hidden leaves both visible. */
export function sliderBall(note: PlaybackNote, t: number): { ball: number; ring: number; size: number } {
  if (t < note.time || t > note.end_time + FADE_OUT_MS) return { ball: 0, ring: 0, size: 1 };
  const grown = Math.min(1, (Math.min(t, note.end_time) - note.time) / FOLLOW_GROW_MS);
  const shown = Math.min(1, (Math.min(t, note.end_time) - note.time) / FOLLOW_IN_MS);
  const gone = Math.max(0, (t - note.end_time) / FADE_OUT_MS);
  return { ball: 1 - gone, ring: shown * (1 - gone), size: (1 - 0.5 * (1 - grown) ** 3) * (1 - 0.2 * gone) };
}

/** How opaque a note is at ``t`` (0 hidden): it fades in over ``fade_in`` once it shows; Hidden fades it out again
 * before its time (a slider by its end), for good; without it, it fades out quickly after its end. */
export function noteOpacity(note: PlaybackNote, t: number, pb: Pick<Playback, "preempt" | "fade_in" | "hidden">): number {
  const appear = note.time - pb.preempt;
  const end = note.kind === "circle" ? note.time : note.end_time;
  if (t < appear || t > end + FADE_OUT_MS) return 0;
  const shown = Math.min(1, (t - appear) / Math.max(1, pb.fade_in));
  if (t > end) return pb.hidden && note.kind !== "spinner" ? 0 : shown * (1 - (t - end) / FADE_OUT_MS);
  if (pb.hidden) {
    const out = appear + pb.fade_in;
    const outFor = note.kind === "circle" ? pb.preempt * 0.3 : Math.max(1, end - out);
    if (t > out) return Math.max(0, 1 - (t - out) / outFor);
  }
  return shown;
}

/** The first mistake after ``t`` (a little after, so pressing Next twice moves on) and the last before it. */
export function nextMistake(mistakes: readonly Mistake[], t: number): Mistake | undefined {
  return mistakes.find((m) => m.time > t + 1);
}

export function previousMistake(mistakes: readonly Mistake[], t: number): Mistake | undefined {
  for (let i = mistakes.length - 1; i >= 0; i--) if (mistakes[i].time < t - 1) return mistakes[i];
  return undefined;
}

/** A player's clock: m:ss.t (tenths). */
export function playerClock(ms: number): string {
  const tenths = Math.max(0, Math.round(ms / 100));
  const m = Math.floor(tenths / 600);
  const s = Math.floor((tenths % 600) / 10);
  return `${m}:${String(s).padStart(2, "0")}.${tenths % 10}`;
}

/** What the timeline counts (its legend: a label, then how many): misses; combo breaks without a miss (a slider's head
 * missed, or its ball left: the report's combo and slider breaks); and missed slider ends. */
export const MISTAKE_KINDS: { kind: Mistake["kind"]; label: string }[] = [
  { kind: "miss", label: "Misses" },
  { kind: "slider_break", label: "Combo breaks" },
  { kind: "slider_end", label: "Missed slider ends" },
];
