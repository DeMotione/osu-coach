import { describe, expect, it } from "vitest";

import type { Schemas } from "../api/client";
import { averageAlong, clicksSay, distanceWord, jumpAngle, jumpDirection, jumpDistance, jumpName, overshoot, screenPart, weakJumps } from "./aimWords";

describe("aim words", () => {
  it("names the groups of jumps as a player would", () => {
    expect(jumpDirection("up-right")).toBe("jumps moving up-right");
    expect(jumpDistance("<0.5")).toBe("very short jumps (under 0.5 circle)");
    expect(jumpDistance("1.5-2")).toBe("jumps of 1.5 to 2 circle widths");
    expect(jumpDistance("4+")).toBe("long jumps (4+ circle widths)");
    expect(jumpAngle("sharp (<60°)")).toBe("sharp turns");
    expect(screenPart("top-left")).toBe("notes in the top left of the screen");
  });

  it("names the worst kind of jump in a sentence, whichever way the jumps are told apart", () => {
    expect(jumpName("distance", "4+")).toBe("long jumps");
    expect(jumpName("distance", "3-4")).toBe("jumps of 3 to 4 circle widths");
    expect(jumpName("direction", "left")).toBe("jumps moving left");
    expect(jumpName("angle", "sharp (<60°)")).toBe("sharp turns");
    expect(weakJumps("distance", [{ label: "4+", ratio: 3.36 }])).toEqual({ what: "Long jumps are your weak spot", more: "over 4 circle widths you miss 3.4x as often as usual." });
    expect(weakJumps("direction", [{ label: "left", ratio: 1.6 }, { label: "up", ratio: 2 }])).toEqual({
      what: "Jumps moving left and up are your weak spots", more: "you miss them up to 2.0x as often as usual.",
    });
    expect(weakJumps("angle", [{ label: "medium", ratio: 1.5 }])).toEqual({ what: "Medium turns are your weak spot", more: "you miss them 1.5x as often as usual." });
  });

  it("says over- and undershoot in circle widths, and nothing for noise", () => {
    expect(overshoot(0.04)).toBe("Your clicks land neither short nor past the notes.");
    expect(overshoot(0.3)).toBe("You overshoot: your clicks land about a tenth of a circle past the notes, along the jump.");
    expect(overshoot(-0.5)).toBe("You undershoot: your clicks land about a fifth of a circle short of the notes, along the jump.");
    expect(overshoot(null)).toBeNull();
    expect(distanceWord(0.04, -0.8)).toBe("You judge it well");
    expect(distanceWord(0.3, 5)).toBe("You go past the notes");
    expect(distanceWord(-0.5, -5)).toBe("You fall short");
    expect(distanceWord(0.3, -0.8)).toBeUndefined(); // the number says the opposite
    expect(distanceWord(null, 1)).toBeUndefined();
  });

  it("averages the over/undershoot of the groups with enough notes", () => {
    const rows = [{ along: 0.2, objects: 100 }, { along: -0.2, objects: 300 }, { along: 5, objects: 3 }];
    expect(averageAlong(rows, 40)).toBeCloseTo(-0.1);
    expect(averageAlong([{ along: null, objects: 500 }], 40)).toBeNull();
  });

  it("says where the average click is and which way the misses go", () => {
    const clicks = (view: "screen" | "movement", mean: [number, number], misses: [number, number][]) =>
      ({ view, x: misses.map((m) => m[0]), y: misses.map((m) => m[1]), hit: misses.map(() => false), summary: { mean_r: mean } }) as unknown as Schemas["Clicks"];
    const around = Array.from({ length: 80 }, (_, i): [number, number] => [1.2 * Math.cos(i), 1.2 * Math.sin(i)]);
    expect(clicksSay(clicks("screen", [0.01, 0], around))).toEqual({ where: "Your average click is right in the centre.", misses: "Your misses go in every direction." });
    const lower = around.map(([x, y]): [number, number] => [x, Math.abs(y)]);
    expect(clicksSay(clicks("screen", [0, 0.3], lower))).toEqual({ where: "Your average click is 30% of the circle's radius off, down.", misses: "Your misses mostly go down." });
    const short = around.map(([x, y]): [number, number] => [-Math.abs(x), y]);
    expect(clicksSay(clicks("movement", [-0.08, 0], short))).toEqual({
      where: "Your average click is almost in the centre.", misses: "The jumps you miss mostly fall short of the note.",
    });
    expect(clicksSay(clicks("screen", [0, 0], around.slice(0, 10))).misses).toBe(""); // too few to tell
  });
});
