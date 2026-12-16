/**
 * Map Pool Practice's pool (map-pool-practice/SPEC.md, views 3 and 4): the maps read from the pool's files, the
 * difficulty and slot picked for each, the slots the picker offers, and each map's numbers with its slot's mod.
 * Pure: no React, no API calls.
 */
import type { Schemas } from "../api/client";

export type PoolMap = Schemas["PoolMap"];
export type PoolDifficulty = Schemas["PoolDifficulty"];

export type ModId = "NM" | "HR" | "HD" | "DT" | "FM" | "TB";

/** The slots' mods, in tournament order; ``min``: slots the picker offers at first; ``max``: never more. */
export const MODS: { id: ModId; label: string; min: number; max?: number }[] = [
  { id: "NM", label: "No mod", min: 5 },
  { id: "HR", label: "Hard rock", min: 2 },
  { id: "HD", label: "Hidden", min: 2 },
  { id: "DT", label: "Double time", min: 3 },
  { id: "FM", label: "Free mod", min: 2 },
  { id: "TB", label: "Tiebreaker", min: 1, max: 1 },
];

/** A slot: "NM 1", "DT 3", "TB 1". */
export type Slot = `${ModId} ${number}`;

export interface PoolRow {
  id: number;
  map: PoolMap;
  /** index into ``map.difficulties`` (hardest first) */
  diff: number;
  slot: Slot | null;
}

export function slotParts(slot: Slot): { mod: ModId; n: number } {
  const [mod, n] = slot.split(" ");
  return { mod: mod as ModId, n: Number(n) };
}

/** What a slot is called: "NM 1", but the only tiebreaker is just "TB". */
export function slotName(slot: Slot): string {
  const { mod } = slotParts(slot);
  return MODS.find((m) => m.id === mod)?.max === 1 ? mod : slot;
}

/** The order the pool's table lists the slots in (the owner's: Hidden before Hard Rock). */
export const TABLE_ORDER: ModId[] = ["NM", "HD", "HR", "DT", "FM", "TB"];

const rank = (slot: Slot) => {
  const { mod, n } = slotParts(slot);
  return TABLE_ORDER.indexOf(mod) * 1000 + n;
};

/** The pool in slot order as soon as a slot is picked: NM, HD, HR, DT, FM, TB, each by number; the maps without a
 * slot yet after them, in the order they were added. */
export function tidy(rows: PoolRow[]): PoolRow[] {
  const slotted = rows.filter((r) => r.slot).sort((a, b) => rank(a.slot as Slot) - rank(b.slot as Slot));
  return [...slotted, ...rows.filter((r) => !r.slot)];
}

/** The map ``id`` takes ``slot``; the map that had it takes the first one's old slot (a swap, or none). */
export function pickSlot(rows: PoolRow[], id: number, slot: Slot | null): PoolRow[] {
  const old = rows.find((r) => r.id === id)?.slot ?? null;
  if (old === slot) return rows;
  return tidy(rows.map((r) => (r.id === id ? { ...r, slot } : slot && r.slot === slot ? { ...r, slot: old } : r)));
}

export function removeRow(rows: PoolRow[], id: number): PoolRow[] {
  return tidy(rows.filter((r) => r.id !== id));
}

export function pickDifficulty(rows: PoolRow[], id: number, diff: number): PoolRow[] {
  return rows.map((r) => (r.id === id ? { ...r, diff } : r));
}

/** The maps added at the bottom without a slot, leaving out those already in the pool (every difficulty of theirs
 * is). ``nextId``: the first id to give. */
export function addMaps(rows: PoolRow[], maps: PoolMap[], nextId: number): PoolRow[] {
  const seen = new Set(rows.flatMap((r) => r.map.difficulties.map((d) => d.md5)));
  const added: PoolRow[] = [];
  for (const map of maps) {
    const md5s = map.difficulties.map((d) => d.md5);
    if (!md5s.length || md5s.every((m) => seen.has(m))) continue;
    md5s.forEach((m) => seen.add(m));
    added.push({ id: nextId + added.length, map, diff: 0, slot: null });
  }
  return [...rows, ...added];
}

export interface SlotChoice {
  slot: Slot;
  name: string;
  /** the map that has it, if any */
  owner: PoolRow | null;
}

/** The slots the picker offers, by mod: at least ``min``, and always one free after the highest taken (but the
 * tiebreaker, which is one). */
export function slotGroups(rows: PoolRow[]): { mod: (typeof MODS)[number]; slots: SlotChoice[] }[] {
  const owners = new Map(rows.filter((r) => r.slot).map((r) => [r.slot as Slot, r]));
  return MODS.map((mod) => {
    const taken = rows.filter((r) => r.slot && slotParts(r.slot).mod === mod.id).map((r) => slotParts(r.slot as Slot).n);
    const count = mod.max ?? Math.max(mod.min, Math.max(0, ...taken) + 1);
    const slots = Array.from({ length: count }, (_, i) => {
      const slot = `${mod.id} ${i + 1}` as Slot;
      return { slot, name: slotName(slot), owner: owners.get(slot) ?? null };
    });
    return { mod, slots };
  });
}

// ------------------------------------------------------------------ numbers with the slot's mod
const DT_RATE = 1.5;

/** Approach rate in ms before the circle is hit, and back. */
const arToMs = (ar: number) => (ar > 5 ? 1200 - 150 * (ar - 5) : 1800 - 120 * ar);
const msToAr = (ms: number) => (ms < 1200 ? 5 + (1200 - ms) / 150 : (1800 - ms) / 120);

export function arWith(mod: ModId | null, ar: number): number {
  if (mod === "HR") return Math.min(10, ar * 1.4);
  if (mod === "DT") return msToAr(arToMs(ar) / DT_RATE);
  return ar;
}

export interface Numbers {
  stars: number | null;
  bpm: number;
  ar: number;
  /** seconds */
  length: number;
}

/** A difficulty's numbers with a slot's mod (none: as the file has them; FM and TB play as no mod). */
export function numbersWith(slot: Slot | null, d: PoolDifficulty): Numbers {
  const mod = slot ? slotParts(slot).mod : null;
  const dt = mod === "DT";
  const stars = mod === "HR" ? d.stars.hr : mod === "HD" ? d.stars.hd : dt ? d.stars.dt : d.stars.nm;
  return {
    stars: stars ?? null,
    bpm: dt ? d.bpm * DT_RATE : d.bpm,
    ar: arWith(mod, d.ar),
    length: dt ? d.length / DT_RATE : d.length,
  };
}

/** "1:05" */
export function mmss(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Where a difficulty's background image is served; null: it has none (the "Map to Train" box shows a music note
 * placeholder instead, map-pool-practice/SPEC.md view 5). */
export const imageUrl = (d: PoolDifficulty): string | null =>
  d.image ? `/api/map-pool/images/${encodeURIComponent(d.image)}` : null;

/** "Artist – Title" */
export const mapName = (m: PoolMap) => `${m.artist} – ${m.title}`;

/** The message for files no map could be read from: a title ("1 file skipped") and what happened. */
export function skippedNote(names: string[]): { title: string; text: string } | null {
  if (!names.length) return null;
  const shown = names.slice(0, 3).join(", ");
  const more = names.length > 3 ? ` and ${names.length - 3} more` : "";
  return {
    title: `${names.length} ${names.length === 1 ? "file" : "files"} skipped`,
    text: `No map could be read from ${shown}${more}. Only .osu and .osz files work here.`,
  };
}
