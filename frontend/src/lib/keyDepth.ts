/** How deep the player's key goes and what happens on the way, for Gear's drawing "How deep you press". */
import type { Schemas } from "../api/client";

type Setup = Schemas["SetupModel"];

const STROKE = 4; // mm: most magnetic switches

/** Depths in mm from the top. ``clicks``, ``letsGo``: the fixed points; ``zone``: where rapid trigger works; ``note``:
 * the drawing in a sentence, or what is missing for it. */
export interface KeyDepth {
  stroke: number;
  clicks: number | null;
  letsGo: number | null;
  zone: { from: number; to: number } | null;
  note: string;
}

const depth = (v: number | null | undefined) => (v && v > 0 ? v : null);
/** "0.35 mm" */
export const depthMm = (v: number) => `${Math.round(v * 100) / 100} mm`;

const rapid = (down: number, up: number) => `In the pink part the key clicks after ${depthMm(down)} down and lets go after ${depthMm(up)} up.`;

/** Rapid trigger counts as on for a SayoDevice until it is switched off. */
export const rtOn = (s: Setup) => s.sayo_rt ?? true;

/** The key of ``s``; null when there is nothing to draw: an ordinary keyboard, or no actuation point yet. */
export function keyDepth(s: Setup): KeyDepth | null {
  if (s.keyboard === "rapid_trigger") {
    const clicks = depth(s.actuation_mm);
    if (clicks === null) return null;
    const move = depth(s.rt_release_mm);
    return {
      stroke: STROKE,
      clicks,
      letsGo: null,
      zone: move !== null && clicks < STROKE ? { from: clicks, to: STROKE } : null,
      note: move !== null ? rapid(move, move) : `The key clicks at ${depthMm(clicks)}. Fill in the sensitivity to see rapid trigger.`,
    };
  }
  if (s.keyboard !== "sayo") return null;
  const stroke = depth(s.sayo_stroke_mm) ?? STROKE;
  const key = { stroke, clicks: depth(s.sayo_trigger_mm), letsGo: depth(s.sayo_release_mm) };
  if (!rtOn(s)) return { ...key, zone: null, note: fixed(key) };
  const from = s.sayo_full_stroke ? 0 : s.sayo_rt_upper_mm;
  const to = s.sayo_full_stroke ? stroke : s.sayo_rt_lower_mm;
  if (from == null || to == null) return { ...key, zone: null, note: "Fill in RT Upper Bound and RT Lower Bound to see where rapid trigger works." };
  if (Math.min(to, stroke) <= from) return { ...key, zone: null, note: "Rapid trigger has no room: RT Lower Bound must be deeper than RT Upper Bound, within the stroke." };
  const down = depth(s.sayo_rt_trigger_mm);
  const up = depth(s.sayo_rt_release_mm);
  return {
    ...key,
    zone: { from, to: Math.min(to, stroke) },
    note: down !== null && up !== null ? rapid(down, up) : "Rapid trigger works in the pink part. Fill in RT Trigger and RT Release to see how.",
  };
}

function fixed({ clicks, letsGo }: Pick<KeyDepth, "clicks" | "letsGo">): string {
  if (clicks !== null && letsGo !== null) return `The key clicks at ${depthMm(clicks)} and lets go at ${depthMm(letsGo)}.`;
  if (clicks !== null) return `The key clicks at ${depthMm(clicks)}. Fill in Release to see where it lets go.`;
  if (letsGo !== null) return `The key lets go at ${depthMm(letsGo)}. Fill in Trigger to see where it clicks.`;
  return "Fill in Trigger and Release to see your key here.";
}
