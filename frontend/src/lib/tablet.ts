/** The tablet, its area and the playfield in it (#199): the Aim page's heat map of misses is drawn on them. */
import type { Schemas } from "../api/client";

type Setup = Schemas["SetupModel"];

/** Tablets whose active area we know, one entry per size (models that share a size share an entry). */
export const TABLETS: { key: string; name: string; w: number; h: number }[] = [
  { key: "152x95", name: "Wacom CTL-472 / CTL-4100 / CTL-480", w: 152, h: 95 },
  { key: "216x135", name: "Wacom CTL-672 / CTL-6100", w: 216, h: 135 },
  { key: "224x148", name: "Wacom PTH-660 (Intuos Pro M)", w: 224, h: 148 },
  { key: "152.4x101.6", name: "XP-Pen Star G640", w: 152.4, h: 101.6 },
  { key: "254x158.75", name: "XP-Pen Deco 01 V2", w: 254, h: 158.75 },
  { key: "121.92x76.2", name: "Huion H430P", w: 121.92, h: 76.2 },
];

/** The entry of the tablet ``w`` × ``h`` mm, if it is one we know. */
export function tabletOf(w: number | null | undefined, h: number | null | undefined) {
  return w && h ? TABLETS.find((t) => Math.abs(t.w - w) < 0.05 && Math.abs(t.h - h) < 0.05) : undefined;
}

/** osu!'s playfield on the screen: 80 % of its height, 4 : 3, shifted down by 8 of its 384 osu!px. */
export const PLAYFIELD_SCREEN_FRACTION = 0.8;
const PLAYFIELD_SHIFT = 8;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * What the heat map is drawn on, in the frame's unit (mm on a tablet, px on a screen): ``surface``: the tablet, a plain
 * surface around the area when the tablet is unknown, or the screen; ``frame``: all that is drawn (an area may reach
 * past the tablet's edge); ``tablet``: the surface is the player's tablet;
 * ``area``: the tablet area (null on a screen); ``assumed``: its position is unknown, so it is drawn centred;
 * ``playfield``: where the notes are, inside the area (or the screen).
 */
export interface TabletView {
  unit: "mm" | "px";
  surface: Rect;
  frame: Rect;
  tablet: boolean;
  area: Rect | null;
  assumed: boolean;
  playfield: Rect;
  /** the screen, px: the area maps onto it */
  screen: { w: number; h: number };
  /** drawn for a mouse: ``mm`` is how far it moves per px of the screen (null: its DPI isn't set) */
  mouse?: { mm: number | null };
}

/** The playfield inside a screen ``w`` × ``h`` (any unit: the area maps onto the whole screen). */
export function playfieldIn(screenW: number, screenH: number, box: Rect): Rect {
  const h = screenH * PLAYFIELD_SCREEN_FRACTION;
  const w = (h * 4) / 3;
  const scale = h / 384;
  const sx = box.w / screenW;
  const sy = box.h / screenH;
  return { x: box.x + ((screenW - w) / 2) * sx, y: box.y + ((screenH - h) / 2 + PLAYFIELD_SHIFT * scale) * sy, w: w * sx, h: h * sy };
}

/** How many quarters the area (and so the tablet under it) is turned, clockwise: 0 to 3. */
export const quarterTurns = (s: Setup): number => ((Math.round((s.area_rotation ?? 0) / 90) % 4) + 4) % 4;

/** The tablet as it lies in front of the player: an area turned by a quarter or a half in the driver means the tablet is
 * turned, so its sides and the middle of the area turn with it, and the area stands upright as it is on the screen. What is
 * left of the turn (a few degrees) isn't drawn. Null: the tablet's size isn't known. */
export function heldTablet(s: Setup): { w: number; h: number; x: number; y: number; known: boolean } | null {
  const w = s.tablet_w_mm;
  const h = s.tablet_h_mm;
  if (!w || !h) return null;
  const known = s.area_x_mm != null && s.area_y_mm != null;
  const x = known ? (s.area_x_mm as number) : w / 2;
  const y = known ? (s.area_y_mm as number) : h / 2;
  const quarters = quarterTurns(s);
  if (quarters === 1) return { w: h, h: w, x: y, y: w - x, known };
  if (quarters === 2) return { w, h, x: w - x, y: h - y, known };
  if (quarters === 3) return { w: h, h: w, x: h - y, y: x, known };
  return { w, h, x, y, known };
}

/** The view of ``s``: the tablet and its area when the area is known, the screen otherwise (a mouse, no area yet). */
export function tabletView(s: Setup): TabletView {
  const screenW = s.screen_w_px || 1920;
  const screenH = s.screen_h_px || 1080;
  const aw = s.area_w_mm;
  const ah = s.area_h_mm;
  if (s.device !== "tablet" || !aw || !ah) {
    const frame = { x: 0, y: 0, w: screenW, h: screenH };
    return { unit: "px", surface: frame, frame, tablet: false, area: null, assumed: false, playfield: playfieldIn(screenW, screenH, frame), screen: { w: screenW, h: screenH } };
  }
  const held = heldTablet(s);
  if (!held) {
    // no tablet: the area on a plain surface a little larger than it
    const area = { x: aw * 0.125, y: ah * 0.125, w: aw, h: ah };
    const surface = { x: 0, y: 0, w: aw * 1.25, h: ah * 1.25 };
    return { unit: "mm", surface, frame: surface, tablet: false, area, assumed: false, playfield: playfieldIn(screenW, screenH, area), screen: { w: screenW, h: screenH } };
  }
  const { w: tw, h: th, x: cx, y: cy, known } = held;
  const area = { x: cx - aw / 2, y: cy - ah / 2, w: aw, h: ah };
  // an area reaching past the tablet's edge is drawn whole
  const x0 = Math.min(0, area.x);
  const y0 = Math.min(0, area.y);
  const frame = { x: x0, y: y0, w: Math.max(tw, area.x + aw) - x0, h: Math.max(th, area.y + ah) - y0 };
  return {
    unit: "mm", surface: { x: 0, y: 0, w: tw, h: th }, frame, tablet: true, area, assumed: !known,
    playfield: playfieldIn(screenW, screenH, area), screen: { w: screenW, h: screenH },
  };
}

/** The area reaches past the edge of the player's tablet, on any side. */
export function overEdge(view: TabletView): boolean {
  const { area: a, surface: s } = view;
  if (!view.tablet || !a) return false;
  const off = 0.05; // mm: what rounding a size leaves
  return a.x < s.x - off || a.y < s.y - off || a.x + a.w > s.x + s.w + off || a.y + a.h > s.y + s.h + off;
}

/** How far the hand moves the mouse to cross the screen, mm (null without a DPI): one count moves the cursor one px at
 * osu!'s sensitivity 1, which is also what an empty sensitivity stands for. */
export function mouseSpace(s: Setup): { w: number; h: number } | null {
  const pxPerMm = ((s.mouse_dpi ?? 0) * (s.ingame_sens ?? 1)) / 25.4;
  if (!(pxPerMm > 0)) return null;
  return { w: (s.screen_w_px || 1920) / pxPerMm, h: (s.screen_h_px || 1080) / pxPerMm };
}

const MM_PER_INCH = 25.4;

/** The view of a mouse player's movement (``s``): the screen in the mm their mouse moves to cross it, from its DPI and
 * osu!'s sensitivity (raw input: a count of the mouse is ``sensitivity`` px; 1 when it isn't set); in px without a DPI. */
export function mouseView(s: Setup): TabletView {
  const screen = tabletView({ ...s, device: "mouse" });
  if (!s.mouse_dpi) return { ...screen, mouse: { mm: null } };
  const mm = MM_PER_INCH / (s.mouse_dpi * (s.ingame_sens || 1));
  const surface = { x: 0, y: 0, w: screen.screen.w * mm, h: screen.screen.h * mm };
  return { ...screen, unit: "mm", surface, frame: surface, playfield: playfieldIn(screen.screen.w, screen.screen.h, surface), mouse: { mm } };
}

/** How the player's hand moves: their mouse, or the pen on their tablet. */
export const handView = (s: Setup): TabletView => (s.device === "mouse" ? mouseView(s) : tabletView(s));

/** What the settings preview while the setup is typed: the area on the tablet, the tablet alone until the area has a
 * size (null: neither is known), or the mouse's movement. */
export function previewView(s: Setup): TabletView | null {
  const view = handView(s);
  if (s.device === "mouse" || view.area) return view;
  const held = heldTablet(s);
  if (!held) return null;
  const surface = { x: 0, y: 0, w: held.w, h: held.h };
  return { ...view, unit: "mm", surface, frame: surface, tablet: true };
}

/** Whether the area reaches past the edge of the tablet it is on. */
export function pastEdge({ tablet, area: a, surface: t }: TabletView): boolean {
  const slack = 0.05; // sizes are typed to a tenth of a mm
  return tablet && !!a && (a.x < -slack || a.y < -slack || a.x + a.w > t.w + slack || a.y + a.h > t.h + slack);
}

/** Ticks every ``step`` from 0 to ``max``: 50 mm on a tablet (as the reference draws them), 500 px on a screen. */
export function ticks(max: number, step: number): number[] {
  const out: number[] = [];
  for (let v = 0; v <= max + 1e-9; v += step) out.push(Math.round(v * 100) / 100);
  return out;
}

/** "1.33 : 1" */
export const ratio = (w: number, h: number) => `${(w / h).toFixed(2)} : 1`;

/** "152 × 95": millimetres to one decimal, whole numbers without it. */
export const size = (w: number, h: number) => `${mm(w)} × ${mm(h)}`;

export const mm = (v: number) => String(Math.round(v * 10) / 10);

/** Room around a drawing for its rulers and labels, px. */
export interface Margins {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** ``box`` (mm or px) drawn ``width`` px wide and at most ``maxH`` px high with ``m`` around it, centred: ``k`` px per
 * unit, the origin of the units at (``ox``, ``oy``), and the drawing's ``height``. */
export interface Layout {
  k: number;
  ox: number;
  oy: number;
  height: number;
}

export function layout(box: Rect, width: number, maxH: number, m: Margins): Layout {
  const k = width > 0 ? Math.max(0, Math.min((width - m.left - m.right) / box.w, (maxH - m.top - m.bottom) / box.h)) : 0;
  return {
    k,
    ox: (width - m.left - box.w * k - m.right) / 2 + m.left - box.x * k,
    oy: m.top - box.y * k,
    height: Math.round(box.h * k + m.top + m.bottom),
  };
}

/** ``r`` in px on a drawing of ``l``, as svg's rect attributes. */
export const onDrawing = (l: Layout, r: Rect) => ({ x: l.ox + r.x * l.k, y: l.oy + r.y * l.k, width: Math.max(0, r.w * l.k), height: Math.max(0, r.h * l.k) });

/** What a drawing of ``view`` assumes for want of a setting, and where to set it ("" when nothing is missing). */
export function setupNote(view: TabletView, s?: Setup): string {
  if (!s) return "";
  if (view.mouse) {
    if (view.mouse.mm === null) return "Set your mouse DPI in Gear to see how far your hand moves.";
    return s.ingame_sens ? "" : "osu!'s sensitivity isn't set in Gear, so 1× is assumed.";
  }
  if (s.device !== "tablet") return "With a mouse, the playfield is drawn on your screen.";
  if (!view.area) return "Set your tablet area in Gear to see it on your tablet.";
  if (!view.tablet) return "Pick your tablet in Gear to see the area on it.";
  if (view.assumed) return "The area's position isn't set in Gear, so it is drawn in the middle of the tablet.";
  return "";
}
