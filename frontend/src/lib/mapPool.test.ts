import { describe, expect, it } from "vitest";

import { addMaps, arWith, mmss, numbersWith, pickSlot, removeRow, skippedNote, slotGroups, tidy, type PoolDifficulty, type PoolMap, type PoolRow, type Slot } from "./mapPool";

const diff = (md5: string, over: Partial<PoolDifficulty> = {}): PoolDifficulty => ({
  md5,
  name: md5,
  bpm: 180,
  ar: 9,
  length: 90,
  stars: { nm: 6, hr: 6.5, hd: 6.1, dt: 8.4 },
  ...over,
});
const map = (...md5s: string[]): PoolMap => ({ artist: "A", title: md5s.join("+"), difficulties: md5s.map((m) => diff(m)) });
const row = (id: number, slot: Slot | null = null): PoolRow => ({ id, map: map(`m${id}`), diff: 0, slot });
const slots = (rows: PoolRow[]) => rows.map((r) => [r.id, r.slot]);

describe("numbers with the slot's mod", () => {
  it("AR 9 with DT is 10.3", () => {
    expect(arWith("DT", 9).toFixed(1)).toBe("10.3");
  });

  it("DT turns AR into ms, divides by 1.5 and back, below and above AR 5", () => {
    expect(arWith("DT", 5)).toBeCloseTo(7.67, 2); // 1200 ms -> 800 ms
    expect(arWith("DT", 0)).toBeCloseTo(5, 5); // 1800 ms -> 1200 ms
    expect(arWith("DT", 10)).toBeCloseTo(11, 5); // 450 ms -> 300 ms
  });

  it("HR multiplies AR by 1.4, at most 10", () => {
    expect(arWith("HR", 5)).toBeCloseTo(7);
    expect(arWith("HR", 9)).toBe(10);
  });

  it("no mod, HD, FM and TB keep AR", () => {
    for (const mod of [null, "HD", "FM", "TB"] as const) expect(arWith(mod, 8.5)).toBe(8.5);
  });

  it("DT plays 1.5x faster and shorter, with DT's stars; HR and HD use their own stars", () => {
    const d = diff("x");
    expect(numbersWith("DT 1", d)).toMatchObject({ bpm: 270, length: 60, stars: 8.4 });
    expect(numbersWith("HR 1", d)).toMatchObject({ bpm: 180, length: 90, stars: 6.5, ar: 10 });
    expect(numbersWith("HD 2", d).stars).toBe(6.1);
    expect(numbersWith("FM 1", d)).toMatchObject({ stars: 6, ar: 9 });
    expect(numbersWith(null, d)).toMatchObject({ stars: 6, ar: 9, bpm: 180 });
  });

  it("writes lengths as m:ss", () => {
    expect(mmss(65)).toBe("1:05");
    expect(mmss(312)).toBe("5:12");
  });
});

describe("slots", () => {
  it("picking a taken slot swaps the two maps", () => {
    const rows = [row(1, "NM 1"), row(2, "HR 1"), row(3)];
    expect(slots(pickSlot(rows, 2, "NM 1"))).toEqual([[2, "NM 1"], [1, "HR 1"], [3, null]]);
  });

  it("a map without a slot that takes a taken one leaves the other without one", () => {
    const rows = [row(1, "NM 1"), row(2)];
    expect(slots(pickSlot(rows, 2, "NM 1"))).toEqual([[2, "NM 1"], [1, null]]);
  });

  it("offers one free slot more than the pool uses, but only one tiebreaker", () => {
    const counts = (rows: PoolRow[]) => Object.fromEntries(slotGroups(rows).map((g) => [g.mod.id, g.slots.length]));
    expect(counts([])).toEqual({ NM: 5, HR: 2, HD: 2, DT: 3, FM: 2, TB: 1 });
    const used = counts([row(1, "HR 1"), row(2, "HR 2"), row(3, "TB 1"), row(4, "NM 5")]);
    expect(used).toMatchObject({ HR: 3, NM: 6, TB: 1 });
    expect(slotGroups([]).find((g) => g.mod.id === "TB")?.slots[0].name).toBe("TB");
  });

  it("names who has a slot", () => {
    const rows = [row(1, "DT 2")];
    const dt = slotGroups(rows).find((g) => g.mod.id === "DT")!;
    expect(dt.slots.map((s) => s.owner?.id ?? null)).toEqual([null, 1, null]);
  });
});

describe("sorting", () => {
  it("sorts as soon as a slot is picked: NM, HD, HR, DT, FM, TB, each by number, maps without a slot last", () => {
    const rows = [row(1, "TB 1"), row(2), row(3, "DT 1"), row(4, "NM 2"), row(5, "HR 1"), row(6), row(7, "NM 1"), row(8, "FM 1"), row(9, "HD 1")];
    expect(slots(tidy(rows))).toEqual([
      [7, "NM 1"], [4, "NM 2"], [9, "HD 1"], [5, "HR 1"], [3, "DT 1"], [8, "FM 1"], [1, "TB 1"], [2, null], [6, null],
    ]);
  });

  it("puts a map in its place the moment its slot is picked", () => {
    const rows = [row(1, "NM 1"), row(2, "HR 1"), row(3), row(4)];
    expect(slots(pickSlot(rows, 4, "NM 10"))).toEqual([[1, "NM 1"], [4, "NM 10"], [2, "HR 1"], [3, null]]);
    expect(slots(pickSlot(rows, 3, "HD 2"))).toEqual([[1, "NM 1"], [3, "HD 2"], [2, "HR 1"], [4, null]]);
  });

  it("keeps the order when a map is removed", () => {
    expect(removeRow([row(1, "HR 1"), row(2), row(3, "NM 1")], 2).map((r) => r.id)).toEqual([3, 1]);
  });
});

describe("adding maps", () => {
  it("adds new maps at the bottom without a slot, and the same map only once", () => {
    const rows = [{ id: 1, map: map("a", "b"), diff: 0, slot: "NM 1" as Slot }];
    const out = addMaps(rows, [map("b"), map("c"), map("c")], 2);
    expect(out.map((r) => [r.id, r.map.title, r.slot])).toEqual([[1, "a+b", "NM 1"], [2, "c", null]]);
  });

  it("says which files were skipped", () => {
    expect(skippedNote([])).toBeNull();
    expect(skippedNote(["notes.txt"])).toEqual({ title: "1 file skipped", text: "No map could be read from notes.txt. Only .osu and .osz files work here." });
    expect(skippedNote(["a", "b", "c", "d", "e"])?.text).toBe("No map could be read from a, b, c and 2 more. Only .osu and .osz files work here.");
  });
});
