/** Why the player misses, in words (Overview). */
import type { PractiseSkill } from "./practise";

interface Cause {
  /** beside its bar */
  label: string;
  /** as the biggest reason's number: "Aim, 49%" */
  short: string;
  /** what practising it means */
  skill: PractiseSkill;
  practise: string;
}

const CAUSES: Record<string, Cause> = {
  aim: { label: "Aim (jumps, notes)", short: "Aim", skill: "aim", practise: "Practise aim" },
  speed_aim: { label: "Aim in streams", short: "Aim in streams", skill: "flow_aim", practise: "Practise spaced streams" },
  early: { label: "Tapped too early", short: "Too early", skill: "accuracy", practise: "Practise accuracy" },
  late: { label: "Tapped too late", short: "Too late", skill: "accuracy", practise: "Practise accuracy" },
  no_tap: { label: "Didn't tap", short: "Didn't tap", skill: "speed", practise: "Practise tapping speed" },
  lost: { label: "Lost track", short: "Lost track", skill: "reading", practise: "Practise reading" },
  notelock: { label: "Clicked too early (notelock)", short: "Notelock", skill: "reading", practise: "Practise reading" },
};

/** A cause's words; one the app doesn't know yet goes by its key. */
export const missCause = (key: string): Cause | (Pick<Cause, "label" | "short"> & Partial<Cause>) =>
  CAUSES[key] ?? { label: key, short: key };
