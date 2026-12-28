import { expect, it } from "vitest";

import { tipSkill } from "./tipSkill";

it("a tip's Practise button is for the skill whose playlist it names, or its subject", () => {
  expect(tipSkill({ category: "Overview", actions: ["Look.", "Focus practice on aim first (the 'Jumps' playlist in Practice)."] })).toEqual({ key: "aim", name: "jumps" });
  expect(tipSkill({ category: "Tapping", actions: ["Train streams (the 'Tapping speed' playlist)."] })).toEqual({ key: "speed", name: "tapping speed" });
  expect(tipSkill({ category: "Reading", actions: ["Practice AR 9-9.5 maps."] })).toEqual({ key: "reading", name: "reading" });
  expect(tipSkill({ category: "Consistency", actions: ["Practice full combos."] })).toBeNull();
});
