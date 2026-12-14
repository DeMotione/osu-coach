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

/** The view of ``s``: the tablet and its area when the area is known, the screen otherwise (a mouse, no area yet). */
export function tabletView(s: Setup): TabletView {
  const screenW = s.screen_w_px || 1920;
  const screenH = s.screen_h_px || 1080;
  const aw = s.area_w_mm;
  const ah = s.area_h_mm;
  if (s.device !== "tablet" || !aw || !ah) {
    const frame = { x: 0, y: 0, w: screenW, h: screenH };
    return { unit: "px", surface: frame, frame, tablet: false, area: null, assumed: false, playfield: playfieldIn(screenW, screenH, frame) };
  }
  const tw = s.tablet_w_mm;
  const th = s.tablet_h_mm;
  if (!tw || !th) {
    // no tablet: the area on a plain surface a little larger than it
    const area = { x: aw * 0.125, y: ah * 0.125, w: aw, h: ah };
    const surface = { x: 0, y: 0, w: aw * 1.25, h: ah * 1.25 };
    return { unit: "mm", surface, frame: surface, tablet: false, area, assumed: false, playfield: playfieldIn(screenW, screenH, area) };
  }
  const known = s.area_x_mm != null && s.area_y_mm != null;
  const cx = known ? (s.area_x_mm as number) : tw / 2;
  const cy = known ? (s.area_y_mm as number) : th / 2;
  const area = { x: cx - aw / 2, y: cy - ah / 2, w: aw, h: ah };
  // an area reaching past the tablet's edge is drawn whole
  const x0 = Math.min(0, area.x);
  const y0 = Math.min(0, area.y);
  const frame = { x: x0, y: y0, w: Math.max(tw, area.x + aw) - x0, h: Math.max(th, area.y + ah) - y0 };
  return { unit: "mm", surface: { x: 0, y: 0, w: tw, h: th }, frame, tablet: true, area, assumed: !known, playfield: playfieldIn(screenW, screenH, area) };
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
