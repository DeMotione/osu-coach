import { describe, expect, it } from "vitest";

import { ends, follows, isCurrent, lineParts, periodDays, periodLabel, periodStart, periodTicks, startLabel, timeline } from "./progressTime";

describe("periodStart", () => {
  it("reads months, ISO weeks and days", () => {
    expect(periodStart("2026-11")).toEqual(new Date(2026, 10, 1));
    expect(periodStart("2026-11-18")).toEqual(new Date(2026, 10, 18));
    expect(periodStart("2026-W01")).toEqual(new Date(2025, 11, 29)); // the week with 4 January 2026 starts on 29 Dec
    expect(periodStart("2026-W47")).toEqual(new Date(2026, 10, 16));
    expect(periodStart("soon")).toBeNull();
  });
});

describe("timeline", () => {
  it("breaks the line where months without plays lie between two months", () => {
    const rows = [{ key: "2021-07", v: 1 }, { key: "2021-08", v: 2 }, { key: "2024-11", v: 3 }, { key: "2024-12", v: null }];
    const pts = timeline(rows, "month", (r) => r.v);
    expect(pts.map((p) => p[1])).toEqual([1, 2, null, 3]);
    expect(pts[0][0]).toBe(new Date(2021, 6, 1).getTime());
    expect(ends(pts)).toEqual({ first: 1, last: 3 });
  });

  it("joins periods one after the other", () => {
    const pts = timeline([{ key: "2026-W46", v: 1 }, { key: "2026-W47", v: 2 }], "week", (r) => r.v);
    expect(pts.map((p) => p[1])).toEqual([1, 2]);
    expect(ends([[0, 5]])).toBeNull();
  });
});

describe("periodLabel", () => {
  it("names a period as people say it", () => {
    expect(periodLabel("2026-10")).toBe("Oct 2026");
    expect(periodLabel("2026-W40")).toBe("the week of 28 Sep");
    expect(periodLabel("2026-11-18")).toBe("18 Nov");
  });
  it("says the year of a day long ago", () => {
    const today = new Date(2026, 11, 27);
    expect(periodLabel("2021-W40", today)).toBe("the week of 4 Oct 2021");
    expect(periodDays("2026-W52", today)).toBe("21 to 27 Dec");
    expect(periodDays("2026-W40", today)).toBe("28 Sep to 4 Oct");
    expect(periodDays("2026-12", today)).toBe("Dec 2026");
    expect(startLabel(new Date(2026, 9, 12), "week", today)).toBe("12 Oct");
  });
});

describe("periods side by side", () => {
  it("knows the current period and the one right after another", () => {
    const today = new Date(2026, 11, 27, 15);
    expect(isCurrent("2026-W52", "week", today)).toBe(true);
    expect(isCurrent("2026-W51", "week", today)).toBe(false);
    expect(follows("2026-W51", "2026-W52", "week")).toBe(true);
    expect(follows("2026-W50", "2026-W52", "week")).toBe(false);
    expect(follows("2025-12", "2026-01", "month")).toBe(true);
  });

  it("marks a few dates on the axis, the newest always", () => {
    const week = (key: string) => periodStart(key)!.getTime();
    expect(periodTicks(week("2026-W42"), week("2026-W52"), "week", 5)).toEqual(["42", "44", "46", "48", "50", "52"].map((w) => week(`2026-W${w}`)));
    expect(periodTicks(week("2026-W52"), week("2026-W52"), "week", 5)).toEqual([week("2026-W52")]);
  });

  it("draws solid between neighbours and dashed over a gap", () => {
    expect(lineParts([[0, 1], [1, 2], [2, null], [3, 4]])).toEqual({ solid: [[[0, 1], [1, 2]]], dashed: [[[1, 2], [3, 4]]] });
  });
});
