/** Finds a tablet area from how far the player's hand comfortably reaches: they scribble on the whole tablet, and the
 * largest area whose circles all lie where they came back often enough is theirs. All in mm on the tablet as it lies in
 * front of the player (``heldTablet``), from its top left corner. */
import type { Schemas } from "../api/client";
import { mm, quarterTurns, size } from "./tablet";

type Setup = Schemas["SetupModel"];

/** A point of a drawn line, mm. */
export type Point = [x: number, y: number];
export type Line = Point[];

export const CELL = 0.5; // a cell of the grid, mm
const BRUSH = 3; // what a line covers on each side of it, mm; taken off again at the edges by usableZone()
const CLOSE = 5; // gaps between scribbles up to twice this wide count as reached, mm
const APART = BRUSH * 3; // back at a cell after moving so far counts as another pass, mm
const MAX_TILT = 30; // degrees
const MIN_WIDTH = 10; // a smaller area is none, mm
const PLAYFIELD = 0.8; // osu! shows circles in a 4:3 box, 384 of the screen's 480 units high and
const PLAYFIELD_DOWN = 8 / 480; // 8 of them under its middle

/** How often the pen passed each cell of the tablet. */
export interface ReachGrid {
  w: number;
  h: number;
  hits: Uint8Array;
  last: Float64Array; // how far the pen had gone when it was last there
  travel: number;
}

export function newGrid(tabletW: number, tabletH: number): ReachGrid {
  const w = Math.floor(tabletW / CELL);
  const h = Math.floor(tabletH / CELL);
  return { w, h, hits: new Uint8Array(w * h), last: new Float64Array(w * h).fill(-1e9), travel: 0 };
}

function stamp(g: ReachGrid, x: number, y: number) {
  const r = BRUSH / CELL;
  const cx = x / CELL;
  const cy = y / CELL;
  for (let j = Math.max(0, Math.floor(cy - r)); j <= Math.min(g.h - 1, cy + r); j++)
    for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(g.w - 1, cx + r); i++) {
      if ((i + 0.5 - cx) ** 2 + (j + 0.5 - cy) ** 2 > r * r) continue;
      const k = j * g.w + i;
      if (g.travel - g.last[k] > APART && g.hits[k] < 255) g.hits[k]++;
      g.last[k] = g.travel;
    }
}

/** The pen went from ``a`` to ``b`` (``a`` undefined: it was put down at ``b``). */
export function addSegment(g: ReachGrid, a: Point | undefined, b: Point) {
  if (!a) {
    g.travel += 1000;
    stamp(g, b[0], b[1]);
    return;
  }
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.ceil(d);
  for (let s = 1; s <= n; s++) {
    g.travel += d / n;
    stamp(g, a[0] + ((b[0] - a[0]) * s) / n, a[1] + ((b[1] - a[1]) * s) / n);
  }
}

export function buildGrid(tabletW: number, tabletH: number, lines: Line[]): ReachGrid {
  const g = newGrid(tabletW, tabletH);
  for (const line of lines) line.forEach((p, i) => addSegment(g, line[i - 1], p));
  return g;
}

/** ``src`` with its cells equal to ``val`` grown by ``r`` cells. */
function grow(src: Uint8Array, w: number, h: number, val: number, r: number): Uint8Array {
  const res = src.slice();
  const R = Math.ceil(r);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      if (src[k] !== val) continue;
      // only cells at a border can reach new ones
      if ((i === 0 || src[k - 1] === val) && (i === w - 1 || src[k + 1] === val) && (j === 0 || src[k - w] === val) && (j === h - 1 || src[k + w] === val)) continue;
      for (let y = Math.max(0, j - R); y <= Math.min(h - 1, j + R); y++)
        for (let x = Math.max(0, i - R); x <= Math.min(w - 1, i + R); x++) if ((x - i) ** 2 + (y - j) ** 2 <= r * r) res[y * w + x] = val;
    }
  return res;
}

/** The cells (1) passed at least ``passes`` times, the gaps between scribbles closed (also those open to the outside),
 * pulled in at the edge by the line's width and ``margin`` mm. */
export function usableZone(g: ReachGrid, passes: number, margin: number): Uint8Array {
  const c = CLOSE / CELL;
  const pad = c + 2; // room around it, so the tablet's edge is no wall
  const w = g.w + 2 * pad;
  const h = g.h + 2 * pad;
  let m: Uint8Array = new Uint8Array(w * h);
  for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) if (g.hits[j * g.w + i] >= passes) m[(j + pad) * w + i + pad] = 1;
  m = grow(m, w, h, 1, c);
  const outside = new Uint8Array(w * h);
  const queue = [0];
  outside[0] = 1;
  for (let k = queue.pop(); k !== undefined; k = queue.pop()) {
    const i = k % w;
    for (const n of [i ? k - 1 : -1, i < w - 1 ? k + 1 : -1, k - w, k + w])
      if (n >= 0 && n < w * h && !outside[n] && !m[n]) {
        outside[n] = 1;
        queue.push(n);
      }
  }
  const full = grow(outside.map((v) => 1 - v), w, h, 0, c);
  const zone = new Uint8Array(g.w * g.h);
  for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) zone[j * g.w + i] = full[(j + pad) * w + i + pad];
  return grow(zone, g.w, g.h, 0, (BRUSH + margin) / CELL);
}

/** The cells for which ``inside`` holds as smooth outlines, mm: closed lines, a hole's too (fill them even-odd). Only for
 * drawing: they are rounded off by about a cell. */
export function outlines(w: number, h: number, inside: (cell: number) => boolean): Line[] {
  // averaged over 5 x 5 cells, in a frame of zeros so that every line closes
  const W = w + 2;
  const H = h + 2;
  const rows = new Float32Array(w * h);
  const f = new Float32Array(W * H);
  const cells = new Uint8Array(w * h);
  for (let k = 0; k < w * h; k++) if (inside(k)) cells[k] = 1;
  for (let j = 0; j < h; j++) {
    const r = j * w;
    for (let i = 0; i < w; i++)
      rows[r + i] = cells[r + Math.max(0, i - 2)] + cells[r + Math.max(0, i - 1)] + cells[r + i] + cells[r + Math.min(w - 1, i + 1)] + cells[r + Math.min(w - 1, i + 2)];
  }
  for (let j = 0; j < h; j++) {
    const [a, b, c, d] = [Math.max(0, j - 2) * w, Math.max(0, j - 1) * w, Math.min(h - 1, j + 1) * w, Math.min(h - 1, j + 2) * w];
    for (let i = 0; i < w; i++) f[(j + 1) * W + i + 1] = (rows[a + i] + rows[b + i] + rows[j * w + i] + rows[c + i] + rows[d + i]) / 25;
  }
  // where the line crosses between two neighbours (2k: k and the one right of it, 2k + 1: k and the one under it), and
  // the crossing that follows: round each square clockwise, from where it goes out to where it comes in again
  const next = new Int32Array(2 * W * H).fill(-1);
  for (let j = 0; j < H - 1; j++)
    for (let i = 0; i < W - 1; i++) {
      const k = j * W + i;
      const [a, b, c, d] = [f[k] >= 0.5, f[k + 1] >= 0.5, f[k + W + 1] >= 0.5, f[k + W] >= 0.5];
      if (a === b && b === c && c === d) continue;
      const corners = [a, b, c, d];
      const sides = [2 * k, 2 * (k + 1) + 1, 2 * (k + W), 2 * k + 1];
      for (let s = 0; s < 4; s++) {
        if (!corners[s] || corners[(s + 1) % 4]) continue;
        let e = (s + 1) % 4;
        while (corners[e] || !corners[(e + 1) % 4]) e = (e + 1) % 4;
        next[sides[s]] = sides[e];
      }
    }
  const out: Line[] = [];
  for (let start = 0; start < next.length; start++) {
    if (next[start] < 0) continue;
    const line: Line = [];
    for (let at = start; next[at] >= 0; ) {
      const k = at >> 1;
      const other = at & 1 ? k + W : k + 1;
      const t = (0.5 - f[k]) / (f[other] - f[k]);
      line.push([((k % W) - 0.5 + (at & 1 ? 0 : t)) * CELL, (Math.floor(k / W) - 0.5 + (at & 1 ? t : 0)) * CELL]);
      const to = next[at];
      next[at] = -1;
      at = to;
    }
    out.push(line);
  }
  return out;
}

/** An area: its middle (``cx``, ``cy``), its size, and how far it is turned (degrees, clockwise). */
export interface Area {
  cx: number;
  cy: number;
  w: number;
  h: number;
  deg: number;
}

/** The whole screen's area around a playfield ``h`` high, and how far its middle is from the playfield's. */
function screenAround(h: number, screenRatio: number) {
  const H = h / PLAYFIELD;
  return { w: H * screenRatio, h: H, dy: -H * PLAYFIELD_DOWN };
}

/** The largest rectangle of the shape ``ratio`` (0: any) that lies fully in the zone. With ``screenRatio`` it is a
 * playfield, and the whole screen's area around it must fit on the tablet too. */
function largest(g: ReachGrid, zone: Uint8Array, ratio: number, maxDeg: number, screenRatio?: number): Area | null {
  const ratios = ratio ? [ratio] : Array.from({ length: 31 }, (_, i) => 1 + i * 0.05);
  const degs = [0];
  for (let d = 1; d <= maxDeg; d++) degs.push(d, -d);
  let best: (Area & { size: number }) | null = null;
  for (const deg of degs) {
    const a = (deg * Math.PI) / 180;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const D = Math.ceil(Math.hypot(g.w, g.h));
    const W = deg ? D : g.w;
    const H = deg ? D : g.h;
    const S = W + 1;
    // the zone turned by -deg: ``sum`` its cells up to each corner, ``right`` / ``down`` how far it goes on from a cell
    const sum = new Int32Array(S * (H + 1));
    const inside = new Uint8Array(W * H);
    for (let j = 0; j < H; j++)
      for (let i = 0, run = 0; i < W; i++) {
        const u = i + 0.5 - W / 2;
        const v = j + 0.5 - H / 2;
        const x = Math.floor(g.w / 2 + u * c - v * s);
        const y = Math.floor(g.h / 2 + u * s + v * c);
        if (x >= 0 && y >= 0 && x < g.w && y < g.h && zone[y * g.w + x]) {
          run++;
          inside[j * W + i] = 1;
        }
        sum[(j + 1) * S + i + 1] = sum[j * S + i + 1] + run;
      }
    const right = new Uint16Array(W * H);
    const down = new Uint16Array(W * H);
    for (let k = W * H - 1; k >= 0; k--)
      if (inside[k]) {
        right[k] = 1 + (k % W < W - 1 ? right[k + 1] : 0);
        down[k] = 1 + (k + W < W * H ? down[k + W] : 0);
      }
    let n = 0;
    let midI = 0;
    let midJ = 0;
    for (let j = 0; j < g.h; j++)
      for (let i = 0; i < g.w; i++)
        if (zone[j * g.w + i]) {
          const x = i + 0.5 - g.w / 2;
          const y = j + 0.5 - g.h / 2;
          n++;
          midI += x * c + y * s;
          midJ += y * c - x * s;
        }
    midI = midI / n + W / 2;
    midJ = midJ / n + H / 2;
    for (const r of ratios) {
      const high = (w: number) => Math.ceil(w / r - 1e-6);
      const fits = (i: number, j: number, w: number) => {
        const h = high(w);
        if (i + w > W || j + h > H) return false;
        if (screenRatio) {
          const A = screenAround(w / r, screenRatio);
          const u = i + w / 2 - W / 2;
          const v = j + h / 2 - H / 2 + A.dy;
          const ca = Math.abs(c);
          const sa = Math.abs(s);
          if (Math.abs(u * c - v * s) + (A.w * ca + A.h * sa) / 2 > g.w / 2 + 1e-6 || Math.abs(u * s + v * c) + (A.w * sa + A.h * ca) / 2 > g.h / 2 + 1e-6) return false;
        }
        return sum[(j + h) * S + i + w] - sum[j * S + i + w] - sum[(j + h) * S + i] + sum[j * S + i] === w * h;
      };
      let w: number = best ? Math.floor(Math.sqrt(best.size * r)) : 0;
      let h = high(w + 1);
      let grew = false;
      for (let k = 0; k < W * H; k++)
        // its top and left sides first: nearly every cell is ruled out by them
        while (right[k] > w && down[k] >= h && fits(k % W, Math.floor(k / W), w + 1)) {
          h = high(++w + 1);
          grew = true;
        }
      if (!grew || (best && (w * w) / r <= best.size)) continue;
      const most = (w * w) / r;
      // the very largest spot can lie far off to one side for a tiny gain: up to 5% of the size is given up to stay near
      // the middle of the zone
      const nearest = (width: number) => {
        let at = [0, 0, Infinity];
        const height = high(width);
        for (let k = 0; k < W * H; k++) {
          if (right[k] < width || down[k] < height) continue;
          const i = k % W;
          const j = Math.floor(k / W);
          const off = Math.hypot(i + width / 2 - midI, j + height / 2 - midJ);
          if (off < at[2] && fits(i, j, width)) at = [i, j, off];
        }
        return at;
      };
      const min = Math.ceil(w * 0.95);
      const goal = nearest(min)[2] + 0.25 / CELL;
      let spot = nearest(w);
      while (w > min && spot[2] > goal) spot = nearest(--w);
      const u = spot[0] + w / 2 - W / 2;
      const v = spot[1] + high(w) / 2 - H / 2;
      best = { size: most, deg, w: w * CELL, h: (w * CELL) / r, cx: (g.w / 2 + u * c - v * s) * CELL, cy: (g.h / 2 + u * s + v * c) * CELL };
    }
  }
  return best && { cx: best.cx, cy: best.cy, w: best.w, h: best.h, deg: best.deg };
}

/** What the player can set about the search. */
export interface FinderOptions {
  /** what must be comfortable to reach: where circles appear, or the whole screen */
  target: "play" | "screen";
  /** the screen's shape: the one in Gear, another, or any (only for the whole screen) */
  shape: "gear" | "16:9" | "16:10" | "4:3" | "any";
  /** how much taller than the screen's shape, % */
  taller: number;
  /** passes that count as comfortable */
  passes: number;
  /** kept from the edge of the reach, mm */
  margin: number;
  tilt: boolean;
}

export const DEFAULTS: FinderOptions = { target: "play", shape: "gear", taller: 0, passes: 3, margin: 1, tilt: false };

export const LIMITS = { taller: { min: 0, max: 60, step: 5 }, passes: { min: 1, max: 6, step: 1 }, margin: { min: 0, max: 10, step: 1 } } as const;

const SHAPES = { "16:9": 16 / 9, "16:10": 1.6, "4:3": 4 / 3 };

/** ``zone``: where the area may lie; ``area``: the whole screen's (null: too little was drawn); ``play``: the playfield in
 * it, when that is what had to be comfortable. */
export interface Found {
  zone: Uint8Array;
  area: Area | null;
  play: Area | null;
}

/** The area for what was drawn; ``screen``: the screen's shape in Gear (width / height). */
export function findArea(g: ReachGrid, o: FinderOptions, screen: number): Found {
  const zone = usableZone(g, o.passes, o.margin);
  const shape = o.shape === "gear" || (o.shape === "any" && o.target === "play") ? screen : o.shape === "any" ? 0 : SHAPES[o.shape];
  const maxDeg = o.tilt ? MAX_TILT : 0;
  if (o.target === "screen") {
    const area = largest(g, zone, shape, maxDeg);
    return { zone, area: area && area.w >= MIN_WIDTH ? area : null, play: null };
  }
  const stretch = 1 + o.taller / 100;
  const play = largest(g, zone, 4 / 3 / stretch, maxDeg, shape / stretch);
  if (!play) return { zone, area: null, play: null };
  const a = screenAround(play.h, shape / stretch);
  const t = (play.deg * Math.PI) / 180;
  if (a.w < MIN_WIDTH) return { zone, area: null, play: null };
  return { zone, area: { deg: play.deg, w: a.w, h: a.h, cx: play.cx - a.dy * Math.sin(t), cy: play.cy + a.dy * Math.cos(t) }, play };
}

/** An area as the tablet driver (and Gear) has it: its middle on the tablet as made, however the player turned it. */
export interface DriverArea {
  w: number;
  h: number;
  x: number;
  y: number;
  rotation: number;
}

const tenth = (v: number) => Math.round(v * 10) / 10;

/** ``area``, on the player's tablet as it lies in front of them, as its driver has it: to a tenth of a mm, and still on
 * the tablet. */
export function driverArea(area: Area, s: Setup): DriverArea {
  const turns = quarterTurns(s);
  const [tw, th] = [s.tablet_w_mm ?? 0, s.tablet_h_mm ?? 0];
  const [heldW, heldH] = turns % 2 ? [th, tw] : [tw, th];
  const down = (v: number) => Math.floor(v * 10 + 1e-6) / 10;
  const [w, h] = [down(area.w), down(area.h)];
  const middle = (c: number, long: number, all: number) => (area.deg ? tenth(c) : Math.max(-down(-long / 2), Math.min(down(all - long / 2), tenth(c))));
  const x = middle(area.cx, w, heldW);
  const y = middle(area.cy, h, heldH);
  const [dx, dy] = turns === 1 ? [tw - y, x] : turns === 2 ? [tw - x, th - y] : turns === 3 ? [y, th - x] : [x, y];
  return { w, h, x: tenth(dx), y: tenth(dy), rotation: (turns * 90 + area.deg + 360) % 360 };
}

/** The whole tablet as an area, turned as the player's is: what the driver must be set to while they draw. Null: the
 * tablet's size isn't known. */
export function wholeTablet(s: Setup): DriverArea | null {
  const [w, h] = [s.tablet_w_mm, s.tablet_h_mm];
  if (!w || !h || Math.min(w, h) < 20) return null;
  const turns = quarterTurns(s);
  return { w: turns % 2 ? h : w, h: turns % 2 ? w : h, x: w / 2, y: h / 2, rotation: turns * 90 };
}

/** "60.4 × 52.7 mm" */
export const areaSize = (a: { w: number; h: number }) => `${size(a.w, a.h)} mm`;

/** The sides of an area that isn't turned, mm from the tablet's top left corner (Wacom's driver asks for them). */
export function edges(a: DriverArea): string | null {
  if (a.rotation) return null;
  return `left ${mm(a.x - a.w / 2)}, top ${mm(a.y - a.h / 2)}, right ${mm(a.x + a.w / 2)}, bottom ${mm(a.y + a.h / 2)}`;
}

const KEY = "osu-coach-area-finder";

/** The options as they were left; whatever isn't one is the default. */
export function loadOptions(): FinderOptions {
  const o: FinderOptions = { ...DEFAULTS };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<FinderOptions> | null;
    if (saved?.target === "screen") o.target = "screen";
    if (saved?.shape && (saved.shape in SHAPES || (saved.shape === "any" && o.target === "screen"))) o.shape = saved.shape;
    for (const k of ["taller", "passes", "margin"] as const) {
      const v = saved?.[k];
      if (typeof v === "number" && v >= LIMITS[k].min && v <= LIMITS[k].max) o[k] = v;
    }
    o.tilt = saved?.tilt === true;
  } catch {
    // unreadable: the defaults
  }
  return o;
}

export function saveOptions(o: FinderOptions) {
  try {
    localStorage.setItem(KEY, JSON.stringify(o));
  } catch {
    // no room, or not allowed: they are only kept for the next time
  }
}
