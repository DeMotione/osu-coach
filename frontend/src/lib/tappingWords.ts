/** The Tapping page's verdicts: what its numbers say, in a sentence each. */
import type { Schemas } from "../api/client";
import { MIN_NOTES } from "./verdict";

export type Tone = "bad" | "good" | "info";
/** A sentence under a chart: the answer first (white), what follows from it after. */
export interface Said {
  tone: Tone;
  lead: string;
  more: string;
}

/** Hit timing: centred, or early / late by how much (a few ms either way is noise in a replay). */
export function timingVerdict(mean: number | null): Said | null {
  if (mean === null || !Number.isFinite(mean)) return null;
  const ms = Math.abs(mean).toFixed(1);
  const way = mean < 0 ? "early" : "late";
  if (Math.abs(mean) < 3) return { tone: "good", lead: "Your timing is centred.", more: `${ms} ms ${way} on average is nothing to fix.` };
  if (Math.abs(mean) < 8) return { tone: "info", lead: `You tap a little ${way}.`, more: `${ms} ms on average is fine, but watch it on high OD maps.` };
  return {
    tone: "bad",
    lead: `You tap ${way}.`,
    more: `${ms} ms on average, on every play, costs you 300s. Check your audio offset, then practise timing on easy maps.`,
  };
}

/** The place in the hit timing chart the mouse is on: "131 ms early: 300 0.00%, 100 0.00%, 50 0.00%" (of all hits). */
export function timingAt(h: Schemas["TimingHistogram"], i: number): string {
  const ms = h.centers[i];
  const share = (hits: number) => (h.total ? ((hits / h.total) * 100).toFixed(2) : "0.00");
  return `${Math.abs(ms).toFixed(0)} ms ${ms < 0 ? "early" : "late"}: 300 ${share(h.n300[i])}%, 100 ${share(h.n100[i])}%, 50 ${share(h.n50[i])}%`;
}

const LEFT = new Set(["K1", "M1", "L"]);
const RIGHT = new Set(["K2", "M2", "R"]);
/** Chatter below this (per 1000 presses) is normal bounce. */
const CHATTER = 5;

/** Keys: chatter first (a hardware problem), then whether streams are alternated. The left keys are K1 / M1 / L, the
 * right ones K2 / M2 / R (osu!stable and lazer name them differently); their shares are said when more than two keys
 * are shown, so the bars don't say them. How the other notes are tapped is the player's choice (single tap, alternate,
 * ...): never judged (#156). ``keys``: with the shares as shown. */
export function keysVerdict(keys: Schemas["KeyUsage"], alternation: number | null): Said | null {
  if (!keys.streams.presses && !keys.other.presses) return null;
  if (keys.chatter_per_1000 !== null && keys.chatter_per_1000 >= CHATTER)
    return {
      tone: "bad",
      lead: "Your keys double-press.",
      more: `${keys.chatter_per_1000.toFixed(1)} presses per 1000 come a few ms after the one before. Check the switch or raise the rapid-trigger / debounce setting.`,
    };
  if (alternation === null) return null;
  if (alternation < 0.8)
    return {
      tone: "bad",
      lead: `You alternate ${Math.round(alternation * 100)}% of stream notes.`,
      more: "The rest you tap twice with one finger, which tires it out. Practise alternating from the first note.",
    };
  const { left, right } = sides(keys.streams);
  const split = keys.streams.shares.length > 2 && left + right > 0;
  const mostly = mostlyWith(keys.other);
  return {
    tone: "good",
    lead: `In streams you use both fingers${split ? `: left ${Math.round((left / (left + right)) * 100)}%, right ${Math.round((right / (left + right)) * 100)}%` : ""}.`,
    more: mostly ? `On other notes you mostly tap with the ${mostly} one.` : "",
  };
}

function sides(group: Schemas["KeyGroup"]) {
  const sum = (keys: Set<string>) => group.shares.filter((s) => keys.has(s.key)).reduce((total, s) => total + s.share, 0);
  return { left: sum(LEFT), right: sum(RIGHT) };
}

/** The finger that taps at least two thirds of a group's notes. */
function mostlyWith(group: Schemas["KeyGroup"]): "left" | "right" | null {
  const { left, right } = sides(group);
  const both = left + right;
  if (!both) return null;
  return left / both >= 2 / 3 ? "left" : right / both >= 2 / 3 ? "right" : null;
}

/** What Stream speed shows and says: the speeds with enough notes to tell, the one with the lowest UR (the best
 * control), the weak ones, and of those the one that wobbles the most. */
export function streamSpeedFacts(sp: Schemas["StreamSpeed"] | null) {
  const rows = (sp?.rows ?? []).filter((r) => r.ur !== null && r.objects >= MIN_NOTES);
  const byUr = [...rows].sort((a, b) => a.ur! - b.ur!);
  const weak = rows.filter((r) => r.weak);
  return { rows, best: byUr[0] ?? null, weak, worst: byUr.filter((r) => r.weak).at(-1) ?? null };
}

/** Do streams fall apart later in a map? The miss rate of the last third of the map against the first, if both rest
 * on enough notes and it is clearly higher. */
export function lateInMap(s: Schemas["StreamsOverTime"] | null): string | null {
  const overall = s?.map.lines.find((l) => l.key === "overall");
  if (!overall || overall.points.length < 3) return null;
  const third = Math.max(1, Math.floor(overall.points.length / 3));
  const rate = (pts: Schemas["StreamPoint"][]) => {
    const n = pts.reduce((sum, p) => sum + (p.miss_rate === null ? 0 : p.n), 0);
    const missed = pts.reduce((sum, p) => sum + (p.miss_rate === null ? 0 : (p.miss_rate / 100) * p.n), 0);
    return { n, rate: n ? missed / n : null };
  };
  const early = rate(overall.points.slice(0, third));
  const late = rate(overall.points.slice(-third));
  if (early.rate === null || late.rate === null || early.n < MIN_NOTES || late.n < MIN_NOTES) return null;
  if (late.rate >= Math.max(early.rate * 1.5, early.rate + 0.01))
    return `Late in maps your streams fall apart more: you miss ${(late.rate * 100).toFixed(1)}% of stream notes in the last third, and ${(early.rate * 100).toFixed(1)}% in the first.`;
  return null;
}

/** Stream speeds (the chart's 10-BPM steps) in words, neighbours joined: [140, 150, 230] → "140 to 159", "230". */
export function bpmRanges(bpms: number[]): string[] {
  const runs: [number, number][] = [];
  for (const b of [...new Set(bpms)].sort((x, y) => x - y)) {
    const last = runs.at(-1);
    if (last && last[1] + 10 === b) last[1] = b;
    else runs.push([b, b]);
  }
  return runs.map(([from, to]) => (from === to ? `${from}` : `${from} to ${to + 9}`));
}

/** The API's names of stream lengths and speeds, in words: "16–31 notes" → "16 to 31 notes", "64+ notes" → "64 notes
 * and more". */
export const groupWords = (group: string) => group.replace("–", " to ").replace(/^(\d+)\+ (\w+)$/, "$1 $2 and more");

export type Client = "stable" | "lazer";

const STABLE_KEYS = ["K1", "K2", "M1", "M2"];

/** The keys' shares as the osu! version chosen records them (#189): its plays are the only ones shown then. lazer
 * records only left and right: L and R (K1 / M1 count as left, K2 / M2 as right). stable tells keyboard keys
 * (K1 / K2) from mouse or pen buttons (M1 / M2): those four, never lazer's L / R. No version chosen: the shares as
 * recorded, of both versions' plays. */
export function keySharesFor(shares: Schemas["KeyShare"][], client?: Client): Schemas["KeyShare"][] {
  if (!client) return shares;
  const by = new Map<string, number>();
  const add = (key: string, share: number) => by.set(key, (by.get(key) ?? 0) + share);
  if (client === "lazer") {
    for (const s of shares) add(LEFT.has(s.key) ? "L" : RIGHT.has(s.key) ? "R" : s.key, s.share);
    for (const k of ["L", "R"]) if (shares.length) add(k, 0);
  } else {
    for (const k of STABLE_KEYS) if (shares.length) add(k, 0);
    for (const s of shares) if (STABLE_KEYS.includes(s.key)) add(s.key, s.share);
  }
  return [...by].map(([key, share]) => ({ key, share }));
}
