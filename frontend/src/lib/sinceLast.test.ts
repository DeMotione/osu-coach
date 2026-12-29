import { describe, expect, it } from "vitest";

import type { Schemas } from "../api/client";
import { countsNothingFrom, mapWeight } from "./levelWeight";
import { shareWords } from "./missCauses";
import { sinceLast, sinceLastText } from "./sinceLast";

const week = (key: string, plays: number, stars: number | null) =>
  ({ key, plays, skills: { accuracy: stars === null ? null : stars * 10 }, star_levels: stars === null ? {} : { accuracy: { stars, low: null, high: null } } }) as unknown as Schemas["PeriodRow"];

describe("since last time (Overview)", () => {
  it("compares the last two weeks with a value, with every play after the first of them", () => {
    const rows = [week("2026-W48", 40, 5.9), week("2026-W50", 30, 6.1), week("2026-W51", 9, null), week("2026-W52", 22, 6.3)];
    const change = sinceLast(rows, "accuracy", true)!;
    expect(change).toEqual({ was: 6.1, now: 6.3, from: "7 Dec", to: "21 Dec", plays: 31 });
    expect(sinceLastText("Accuracy", change, 1, "SR")).toBe("Accuracy went up by 0.2 SR, over 31 plays.");
    expect(sinceLast(rows, "accuracy", false)).toMatchObject({ was: 61, now: 63 });
  });

  it("says nothing on under 20 plays, or on one point", () => {
    expect(sinceLast([week("2026-W50", 30, 6.1), week("2026-W51", 19, 6.3)], "accuracy", true)).toBeNull();
    expect(sinceLast([week("2026-W51", 90, 6.3)], "accuracy", true)).toBeNull();
    expect(sinceLast([], "accuracy", true)).toBeNull();
  });

  it("tells the change between the numbers as shown", () => {
    const at = (was: number, now: number) => sinceLastText("Jumps", { was, now, from: "", to: "", plays: 25 }, 1, "SR");
    expect(at(6.31, 6.34)).toBe("Jumps stayed the same, over 25 plays.");
    expect(at(6.34, 6.06)).toBe("Jumps went down by 0.2 SR, over 25 plays.");
  });
});

describe("how much a map counts", () => {
  it("fully near the level, then less: the backend's weights", () => {
    expect([0.5, 1, 1.5, 2].map((off) => +mapWeight(off, 0.5, 0.5).toFixed(2))).toEqual([1, 0.61, 0.14, 0.01]);
    expect(mapWeight(-1, 0.5, 0.5)).toBe(mapWeight(1, 0.5, 0.5));
    expect(countsNothingFrom(6.78, 0.5, 0.5)).toBe(9);
  });

  it("a share of the misses in words", () => {
    expect([0.97, 0.7, 0.52, 0.49, 0.31].map(shareWords)).toEqual(["Almost all", "Most", "About half", "Almost half", "About 31%"]);
  });
});
