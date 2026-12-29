/** Why the player misses, in words (Overview). */
import type { PractiseSkill } from "./practise";

interface Cause {
  /** beside its bar */
  label: string;
  /** as the biggest reason's number: "Aim, 49%" */
  short: string;
  /** "Almost half of your misses are …", and what it adds in grey */
  are: string;
  more?: string;
  /** what practising it means */
  skill: PractiseSkill;
  practise: string;
}

const CAUSES: Record<string, Cause> = {
  aim: { label: "Aim (jumps, notes)", short: "Aim", are: "aim", more: ", on jumps and single notes", skill: "aim", practise: "Practise aim" },
  speed_aim: { label: "Aim in streams", short: "Aim in streams", are: "aim in streams", more: ", bursts and very fast jumps", skill: "flow_aim", practise: "Practise spaced streams" },
  early: { label: "Tapped too early", short: "Too early", are: "notes you tapped too early", skill: "accuracy", practise: "Practise accuracy" },
  late: { label: "Tapped too late", short: "Too late", are: "notes you tapped too late", skill: "accuracy", practise: "Practise accuracy" },
  no_tap: { label: "Didn't tap", short: "Didn't tap", are: "notes you didn't tap", skill: "speed", practise: "Practise tapping speed" },
  lost: { label: "Lost track", short: "Lost track", are: "notes you lost track of", skill: "reading", practise: "Practise reading" },
  notelock: { label: "Clicked too early (notelock)", short: "Notelock", are: "clicks too early, blocked by the note before (notelock)", skill: "reading", practise: "Practise reading" },
};

/** A cause's words; one the app doesn't know yet goes by its key. */
export const missCause = (key: string): Cause | (Pick<Cause, "label" | "short" | "are"> & Partial<Cause>) =>
  CAUSES[key] ?? { label: key, short: key, are: key };

/** How much of the misses a share is: "Almost half". */
export function shareWords(share: number): string {
  if (share >= 0.95) return "Almost all";
  if (share >= 0.55) return "Most";
  if (share >= 0.5) return "About half";
  if (share >= 0.45) return "Almost half";
  return `About ${Math.round(share * 100)}%`;
}
