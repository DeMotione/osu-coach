import type { Schemas } from "../api/client";

type Tip = Schemas["TipOut"];

/** The skills a tip can name ("the 'Jumps' playlist"), and the one a tip about a subject is for otherwise. */
const NAMED: Record<string, string> = {
  jumps: "aim", "spaced streams": "flow_aim", "tapping speed": "speed", stamina: "stamina", accuracy: "accuracy", sliders: "sliders", reading: "reading",
};
const SUBJECT: Record<string, string> = { Aim: "aim", Sliders: "sliders", Reading: "reading", Accuracy: "accuracy", Stamina: "stamina" };

/** The skill a tip's Practise button makes the plan for, with its name; null: it has none. */
export function tipSkill(tip: Pick<Tip, "category" | "actions">): { key: string; name: string } | null {
  for (const action of tip.actions) {
    const name = /(jumps|spaced streams|tapping speed|stamina|accuracy|sliders|reading)'?\s+playlist/i.exec(action)?.[1].toLowerCase();
    if (name) return { key: NAMED[name], name };
  }
  const key = SUBJECT[tip.category];
  const name = Object.keys(NAMED).find((n) => NAMED[n] === key);
  return key && name ? { key, name } : null;
}
