/** What the replay player shows beside the play (#199), worked out once per replay so a frame only looks things up:
 * the keys pressed (the input overlay), the judgements so far (counts, accuracy, unstable rate), where on the timeline
 * the 100s and 50s gather, which notes are on screen, and where the pen is on the tablet. Times are the map's (ms). */
import type { Playback, PlaybackNote } from "./replay";
import type { Rect } from "./tablet";

/** The index of the first value above ``t`` in an ascending list (its length when none is). */
export function countUpTo(sorted: readonly number[], t: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

// ------------------------------------------------------------------ keys
export type KeyName = "K1" | "K2" | "M1" | "M2";

/** Each key's presses: when it went down and came up (the end of the replay if never). */
export interface KeyPresses {
  key: KeyName;
  down: number[];
  up: number[];
}

/** Which key a frame's bits hold (stable's K1 / K2 set M1 / M2 too: they count as K). */
function held(bits: number): Record<KeyName, boolean> {
  const k1 = (bits & 4) !== 0;
  const k2 = (bits & 8) !== 0;
  return { K1: k1, K2: k2, M1: (bits & 1) !== 0 && !k1, M2: (bits & 2) !== 0 && !k2 };
}

/** The presses of every key the play used (osu!lazer records its two keys as M1 and M2); K1 and K2 when none was. */
export function keyPresses(frames: Playback["frames"]): KeyPresses[] {
  const all: Record<KeyName, KeyPresses> = {
    K1: { key: "K1", down: [], up: [] },
    K2: { key: "K2", down: [], up: [] },
    M1: { key: "M1", down: [], up: [] },
    M2: { key: "M2", down: [], up: [] },
  };
  let before: Record<KeyName, boolean> = { K1: false, K2: false, M1: false, M2: false };
  for (let i = 0; i < frames.t.length; i++) {
    const now = held(frames.keys[i]);
    for (const k of Object.keys(all) as KeyName[]) {
      if (now[k] && !before[k]) all[k].down.push(frames.t[i]);
      else if (!now[k] && before[k]) all[k].up.push(frames.t[i]);
    }
    before = now;
  }
  const end = frames.t.length ? frames.t[frames.t.length - 1] : 0;
  for (const p of Object.values(all)) while (p.up.length < p.down.length) p.up.push(end);
  const used = [all.K1, all.K2, all.M1, all.M2].filter((p) => p.down.length);
  return used.length ? used : [all.K1, all.K2];
}

/** How many times the key was pressed up to ``t``, and whether it is held then. */
export function keyAt(p: KeyPresses, t: number): { count: number; held: boolean } {
  const count = countUpTo(p.down, t);
  return { count, held: count > 0 && p.up[count - 1] > t };
}

// ------------------------------------------------------------------ judgements
/** When a note is judged: a circle at its time, a slider and a spinner at their end. */
export const judgedAt = (n: PlaybackNote) => (n.kind === "circle" ? n.time : n.end_time);

export interface Judgements {
  at: number[]; // ascending: when each judged note was judged
  n300: number[]; // how many of each up to and with that note (prefix counts)
  n100: number[];
  n50: number[];
  miss: number[];
  hitAt: number[]; // ascending: when each note with a hit error was hit (its head's time)
  errSum: number[]; // prefix sums of those errors and of their squares
  errSq: number[];
}

export function judgements(notes: readonly PlaybackNote[]): Judgements {
  const judged = notes.filter((n) => n.result >= 0).sort((a, b) => judgedAt(a) - judgedAt(b));
  const j: Judgements = { at: [], n300: [], n100: [], n50: [], miss: [], hitAt: [], errSum: [], errSq: [] };
  let c3 = 0;
  let c1 = 0;
  let c5 = 0;
  let cm = 0;
  for (const n of judged) {
    if (n.result === 300) c3++;
    else if (n.result === 100) c1++;
    else if (n.result === 50) c5++;
    else cm++;
    j.at.push(judgedAt(n));
    j.n300.push(c3);
    j.n100.push(c1);
    j.n50.push(c5);
    j.miss.push(cm);
  }
  const hits = notes
    .filter((n) => n.error !== null && n.error !== undefined)
    .sort((a, b) => a.time + (a.error as number) - (b.time + (b.error as number)));
  let s = 0;
  let q = 0;
  for (const n of hits) {
    const e = n.error as number;
    s += e;
    q += e * e;
    j.hitAt.push(n.time + e);
    j.errSum.push(s);
    j.errSq.push(q);
  }
  return j;
}

export interface PlayStats {
  n300: number;
  n100: number;
  n50: number;
  miss: number;
  accuracy: number | null; // 0–1; null before the first judgement
  ur: number | null; // the unstable rate: 10 × the hit errors' standard deviation, in real ms (the play's speed out)
  meanError: number | null; // real ms, negative: early on average
}

/** The judgements up to ``t``: counts, accuracy (osu!stable's: 300s, 100s, 50s, misses) and unstable rate. */
export function statsAt(j: Judgements, t: number, rate: number): PlayStats {
  const i = countUpTo(j.at, t) - 1;
  const pick = (a: number[]) => (i >= 0 ? a[i] : 0);
  const n300 = pick(j.n300);
  const n100 = pick(j.n100);
  const n50 = pick(j.n50);
  const miss = pick(j.miss);
  const total = n300 + n100 + n50 + miss;
  const h = countUpTo(j.hitAt, t) - 1;
  let ur: number | null = null;
  let meanError: number | null = null;
  if (h >= 0) {
    const n = h + 1;
    const mean = j.errSum[h] / n;
    meanError = mean / rate;
    ur = n > 1 ? (10 * Math.sqrt(Math.max(0, j.errSq[h] / n - mean * mean))) / rate : null;
  }
  return { n300, n100, n50, miss, accuracy: total ? (300 * n300 + 100 * n100 + 50 * n50) / (300 * total) : null, ur, meanError };
}

export type Grade = "SS" | "S" | "A" | "B" | "C" | "D";

/** The rank the results screen gives these judgements: osu!stable's by the share of 300s (S: over 90 %, no miss
 * and under 1 % 50s), osu!lazer's by accuracy (S: 95 % and no miss). */
export function grade(s: Pick<PlayStats, "n300" | "n100" | "n50" | "miss">, client: "stable" | "lazer" = "stable"): Grade {
  const total = s.n300 + s.n100 + s.n50 + s.miss;
  if (!total) return "D";
  if (s.n300 === total) return "SS";
  if (client === "lazer") {
    const acc = (300 * s.n300 + 100 * s.n100 + 50 * s.n50) / (300 * total);
    if (acc >= 0.95) return s.miss ? "A" : "S";
    return acc >= 0.9 ? "A" : acc >= 0.8 ? "B" : acc >= 0.7 ? "C" : "D";
  }
  const p300 = s.n300 / total;
  const clean = s.miss === 0;
  if (p300 > 0.9 && clean && s.n50 / total < 0.01) return "S";
  if ((p300 > 0.8 && clean) || p300 > 0.9) return "A";
  if ((p300 > 0.7 && clean) || p300 > 0.8) return "B";
  return p300 > 0.6 ? "C" : "D";
}

// ------------------------------------------------------------------ the timeline's colour
export interface Zone {
  from: number; // map ms
  to: number;
  share100: number; // of the notes judged in it (and its neighbours): 0–1
  share50: number;
}

/** The play cut in ``bins`` stretches of time, each with the share of its notes that were 100s and 50s (with the
 * stretches either side, so one note doesn't make a stripe). */
export function accuracyZones(notes: readonly PlaybackNote[], start: number, end: number, bins: number): Zone[] {
  const n = Math.max(1, Math.floor(bins));
  const width = Math.max(1, end - start) / n;
  const all = new Array<number>(n).fill(0);
  const c100 = new Array<number>(n).fill(0);
  const c50 = new Array<number>(n).fill(0);
  for (const note of notes) {
    if (note.result < 0) continue;
    const b = Math.floor((judgedAt(note) - start) / width);
    if (b < 0 || b >= n) continue;
    all[b]++;
    if (note.result === 100) c100[b]++;
    else if (note.result === 50) c50[b]++;
  }
  const near = (a: number[], b: number) => (b > 0 ? a[b - 1] : 0) + a[b] + (b + 1 < n ? a[b + 1] : 0);
  return all.map((_, b) => {
    const total = near(all, b);
    return {
      from: start + b * width,
      to: start + (b + 1) * width,
      share100: total ? near(c100, b) / total : 0,
      share50: total ? near(c50, b) / total : 0,
    };
  });
}

/** How strongly a zone is coloured (0–1): from a few 100s (or 50s) among its notes to many. */
export const zoneTint = (share: number, from: number, full: number) => Math.max(0, Math.min(1, (share - from) / (full - from)));
export const TINT_100 = { from: 0.08, full: 0.4 };
export const TINT_50 = { from: 0.03, full: 0.2 };

// ------------------------------------------------------------------ what is on screen
/** The notes (by index, in map order) that can show at ``t``: from those that started up to ``reach`` ms ago (the
 * longest note's length and its fading out) to the ones appearing within ``preempt``. */
export function onScreen(starts: readonly number[], reach: number, preempt: number, t: number): [number, number] {
  return [countUpTo(starts, t - reach - 1e-6), countUpTo(starts, t + preempt)];
}

// ------------------------------------------------------------------ the pen
/** Where the cursor at ``x``, ``y`` (osu!px) is on the tablet: the playfield's place in the area maps the playfield,
 * and everything around it the same way (the area is the whole screen). */
export function penAt(x: number, y: number, playfield: Rect): { x: number; y: number } {
  return { x: playfield.x + (x / 512) * playfield.w, y: playfield.y + (y / 384) * playfield.h };
}
