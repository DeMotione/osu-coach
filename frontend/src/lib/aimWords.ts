/** The Aim page's groups of jumps in a player's words, for its verdicts and tooltips. */
import type { Schemas } from "../api/client";
import { listed, MIN_NOTES, times } from "./verdict";

export const jumpDirection = (label: string) => `jumps moving ${label}`;

/** "<0.5" / "0.5-1" / "4+" circle widths (diameters) from the previous note. */
export function jumpDistance(label: string): string {
  if (label.startsWith("<")) return `very short jumps (under ${label.slice(1)} circle)`;
  if (label.endsWith("+")) return `long jumps (${label} circle widths)`;
  return `jumps of ${label.replace("-", " to ")} circle widths`;
}

const ANGLE_WORDS: Record<string, string> = {
  "sharp (<60°)": "sharp turns",
  medium: "medium turns",
  "wide (>120°)": "jumps that keep going",
};

export const jumpAngle = (label: string) => ANGLE_WORDS[label] ?? `jumps at ${label} angles`;

/** Short labels for the angle chart's axis. */
export const ANGLE_SHORT: Record<string, string> = {
  "sharp (<60°)": "Sharp turn",
  medium: "Medium",
  "wide (>120°)": "Keeps going",
};

/** The kinds of jump the page compares, each in a chart. */
export type JumpKind = "distance" | "direction" | "angle";

/** A group of jumps in running text, without brackets: "long jumps", "jumps moving right", "sharp turns". */
export function jumpName(kind: JumpKind, label: string): string {
  if (kind === "direction") return jumpDirection(label);
  if (kind === "angle") return jumpAngle(label);
  return jumpDistance(label).replace(/ \(.*\)$/, "");
}

/** What the weakest groups of a chart are, worst first: the words that say it and the words that explain it. */
export function weakJumps(kind: JumpKind, groups: { label: string; ratio: number | null }[]): { what: string; more: string } {
  const { label } = groups[0];
  const often = `${timesAs(Math.max(...groups.map((g) => g.ratio ?? 0)))} as often as usual`;
  if (kind === "direction") {
    const several = groups.length > 1;
    const what = `Jumps moving ${listed(groups.map((g) => g.label))} are your weak ${several ? "spots" : "spot"}`;
    return { what, more: `you miss them ${several ? "up to " : ""}${often}.` };
  }
  const first = `${timesAs(groups[0].ratio)} as often as usual`;
  const what = `${capital(jumpName(kind, label))} are your weak spot`;
  if (kind === "distance" && label.endsWith("+")) return { what, more: `over ${label.slice(0, -1)} circle widths you miss ${first}.` };
  if (kind === "distance" && label.startsWith("<")) return { what, more: `under ${label.slice(1)} circle widths you miss ${first}.` };
  return { what, more: `you miss them ${first}.` };
}

/** "3.4x": how many times your average, in running text. */
export const timesAs = (ratio: number | null) => times(ratio).replace("×", "x");

export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const screenPart = (label: string) => `notes in the ${label.replace("-", " ")} of the screen`;

/** Clicks this close (circle radii) to the notes along the jump: the distance is judged well. */
const WELL = 0.1;

/** The word under the distance error ``shown`` (% of the jump), from the same ``along`` as {@link overshoot}; none when
 * the two point different ways. */
export function distanceWord(along: number | null, shown: number | null): string | undefined {
  if (along === null || !Number.isFinite(along)) return undefined;
  if (Math.abs(along) < WELL) return "You judge it well";
  if (along * (shown ?? 0) <= 0) return undefined;
  return along > 0 ? "You go past the notes" : "You fall short";
}

/**
 * How far past (+) or short of (−) the note your clicks land along the jump, from ``along`` in circle radii: said in
 * circle widths a player can picture; under a tenth of a radius it is noise.
 */
export function overshoot(along: number | null): string | null {
  if (along === null || !Number.isFinite(along)) return null;
  if (Math.abs(along) < WELL) return "Your clicks land neither short nor past the notes.";
  const width = Math.abs(along) / 2; // radii → circle widths
  const amount = width < 0.08 ? "a little" : width < 0.17 ? "about a tenth of a circle" : width < 0.3 ? "about a fifth of a circle" : "about a third of a circle or more";
  return along > 0
    ? `You overshoot: your clicks land ${amount} past the notes, along the jump.`
    : `You undershoot: your clicks land ${amount} short of the notes, along the jump.`;
}

/** The notes-weighted average over/undershoot of the distance groups with enough notes. */
export function averageAlong(rows: { along: number | null; objects: number }[], minNotes: number): number | null {
  let sum = 0;
  let n = 0;
  for (const r of rows) {
    if (r.along === null || r.objects < minNotes) continue;
    sum += r.along * r.objects;
    n += r.objects;
  }
  return n > 0 ? sum / n : null;
}

/** How far apart in length (0–1) the misses' directions have to add up to be called one direction. */
const ONE_WAY = 0.25;
const WAYS = ["to the right", "down and to the right", "down", "down and to the left", "to the left", "up and to the left", "up", "up and to the right"];

/** What the clicks chart says: where the average click is (``where``), and which way the misses go (``misses``, "" with
 * too few to tell). From its own dots: circle radii from the note's centre, y down. */
export function clicksSay(c: Schemas["Clicks"]): { where: string; misses: string } {
  const [mx, my] = [c.summary?.mean_r[0] ?? 0, c.summary?.mean_r[1] ?? 0];
  const off = Math.hypot(mx, my);
  const along = c.view === "movement";
  const side = along ? (mx > 0 ? "past the notes" : "short of the notes") : WAYS[wayOf(mx, my)];
  const where =
    off < 0.04 ? "Your average click is right in the centre."
    : off < 0.15 ? "Your average click is almost in the centre."
    : `Your average click is ${Math.round(off * 100)}% of the circle's radius ${along ? "" : "off, "}${side}.`;
  const missed = c.x.map((x, i) => [x, c.y[i]]).filter(([x, y], i) => !c.hit[i] && Math.hypot(x, y) > 0);
  const n = missed.length;
  if (n < MIN_NOTES) return { where, misses: "" };
  if (along) {
    const lean = missed.filter(([x]) => x < 0).length / n - 0.5;
    if (Math.abs(lean) < Math.max(0.1, 1 / Math.sqrt(n))) return { where, misses: "The jumps you miss fall short about as often as they go past the note." };
    return { where, misses: lean > 0 ? "The jumps you miss mostly fall short of the note." : "The jumps you miss mostly go past the note." };
  }
  // the misses' directions added up, each as long as the others: near 0 when they go every way
  const sx = missed.reduce((s, [x, y]) => s + x / Math.hypot(x, y), 0) / n;
  const sy = missed.reduce((s, [x, y]) => s + y / Math.hypot(x, y), 0) / n;
  if (Math.hypot(sx, sy) < ONE_WAY) return { where, misses: "Your misses go in every direction." };
  return { where, misses: `Your misses mostly go ${WAYS[wayOf(sx, sy)]}.` };
}

/** Which of the eight {@link WAYS} a point lies in (y down). */
const wayOf = (x: number, y: number) => (Math.round(Math.atan2(y, x) / (Math.PI / 4)) + 8) % 8;
