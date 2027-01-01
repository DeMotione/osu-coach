/** The Aim page's groups of jumps in a player's words, for its answer and tooltips. */
import { times } from "./verdict";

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

/** "3.4x": how many times your average, in running text. */
export const timesAs = (ratio: number | null) => times(ratio).replace("×", "x");

export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const screenPart = (label: string) => `notes in the ${label.replace("-", " ")} of the screen`;
