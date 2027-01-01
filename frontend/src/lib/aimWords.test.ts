import { describe, expect, it } from "vitest";

import { jumpAngle, jumpDirection, jumpDistance, jumpName, screenPart } from "./aimWords";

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
  });
});
