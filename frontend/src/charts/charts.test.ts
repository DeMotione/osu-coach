import { describe, expect, it } from "vitest";

import { judge } from "../lib/verdict";
import type { Schemas } from "../api/client";
import { circle, merge, niceMax, responsive } from "./base";
import { mmss, playTimingChart, rangeStats } from "./check";
import { alpha, chartTheme, faded, heat, scoreColor, C } from "./palette";
import { judgedBars, judgedLabel } from "./judged";
import { goalLabelLayout, goalOffsets, goalsChart, starsChart } from "./progress";
import { cleanAt, speedLines, streamSpeedChart, timingChart } from "./tapping";

const t = chartTheme(true);

type AnyOption = Record<string, unknown> & { series?: Record<string, unknown>[] };

describe("helpers", () => {
  it("merges nested options", () => {
    expect(merge({ a: { b: 1, c: 2 }, d: [1] }, { a: { c: 3 }, d: [2] })).toEqual({ a: { b: 1, c: 3 }, d: [2] });
  });

  it("rounds axis maxima", () => {
    expect(niceMax(37, 10, 1.18)).toBe(50);
    expect(niceMax(95, 10, 1.18, 100)).toBe(100);
    expect(niceMax(0.2)).toBe(10);
  });

  it("draws a closed circle", () => {
    const pts = circle(1, 8);
    expect(pts).toHaveLength(9);
    expect(pts[0][0]).toBeCloseTo(pts[8][0]);
    expect(pts.every(([x, y]) => Math.abs(Math.hypot(x, y) - 1) < 1e-9)).toBe(true);
  });

  it("colours scores like the old app: green ≥ 55, red ≤ 45", () => {
    expect(scoreColor(55)).toBe(C.good);
    expect(scoreColor(45)).toBe(C.bad);
    expect(scoreColor(50)).toBe(C.info);
    expect(scoreColor(null)).toBe(C.muted);
    expect(heat(0, t)).not.toBe(heat(1, t));
    expect(alpha("#ff66aa", 0.5)).toBe("rgba(255,102,170,0.5)");
    // a faded colour is an opaque one: no grid line shows through it
    expect(faded("#ffffff", 0.25, "#000000")).toBe("rgb(64,64,64)");
  });

  it("wraps options with narrow-screen overrides", () => {
    const o = responsive({ a: 1 }, { b: 2 }) as { baseOption: unknown; media: { query: { maxWidth: number } }[] };
    expect(o.baseOption).toEqual({ a: 1 });
    expect(o.media[0].query.maxWidth).toBeGreaterThan(0);
  });
});

describe("timing", () => {
  const h: Schemas["TimingHistogram"] = {
    centers: [-1.5, 1.5],
    n300: [10, 0],
    n100: [0, 2],
    n50: [0, 0],
    total: 12,
    share300: 0.83,
    share100: 0.17,
    share50: 0,
    mean: 0.5,
  };

  it("stands each result on the better ones, and drops empty bars (log 0 is undefined)", () => {
    const stacked = timingChart({ ...h, n300: [10, 0], n100: [4, 2], n50: [1, 3] }, "log", 15, t).baseOption as AnyOption;
    expect(stacked.series!.slice(0, 3).map((s) => [s.name, s.data])).toEqual([["50", [15, 5]], ["100", [14, 2]], ["300", [10, null]]]);
    const o = timingChart(h, "log", 15, t).baseOption as AnyOption;
    expect(o.series![2].data).toEqual([10, null]);
    expect((o.yAxis as { type: string }).type).toBe("log");
  });

  it("cuts the peak when zoomed in", () => {
    const o = timingChart(h, "zoom", 50, t).baseOption as AnyOption;
    expect((o.yAxis as { max: number }).max).toBe(5);
  });

  it("ends on a round number of hits over the highest bar", () => {
    const top = (peak: number) => ((timingChart({ ...h, n300: [peak, 0] }, "normal", 3, t).baseOption as AnyOption).yAxis as { max: number }).max;
    expect([10, 678, 18352].map(top)).toEqual([10, 800, 20000]);
  });

  it("colours the stream speeds: red weak, blue the lowest UR, grey the rest, too few notes left out", () => {
    const row = (bpm: number, ur: number, weak = false, objects = 500) => ({ bpm, ur, weak, objects, tap_miss_rate: 0, speed_aim_rate: 0, ur_best: null, ur_plays: 1, ur_trend: 170 });
    const sp: Schemas["StreamSpeed"] = { comfort_bpm: 144, limit_bpm: null, rows: [row(90, 50, false, 3), row(100, 118), row(110, 169), row(140, 278, true)] };
    const o = streamSpeedChart(sp, t).baseOption as AnyOption;
    expect((o.xAxis as { data: string[] }).data).toEqual(["100", "110", "140"]);
    expect((o.series![0].data as { itemStyle: { color: string } }[]).map((d) => d.itemStyle.color)).toEqual([C.info, C.muted, C.bad]);
    expect(o.series![1].data).toEqual([118, null, null]); // "Best control" stands over the blue one
    expect(cleanAt(sp)).toBe("140");
    expect(cleanAt({ ...sp, comfort_bpm: 95 })).toBeNull();
  });

  it("draws the speeds slowest first, each in its own colour, the one that gives in most in red", () => {
    const groups = ["120–149 BPM", "90–119 BPM", "240–269 BPM"];
    const fb = { by_speed: groups.map((group) => ({ group, pos: 1, rel_err: 10, abs_err: 5, miss_rate: 0, n: 9 })), worst_speed: "240–269 BPM" } as Schemas["FallBehind"];
    const lines = speedLines(fb, t);
    expect(lines.map((l) => l.label)).toEqual(["90 to 119", "120 to 149", "240 to 269"]);
    expect(lines.map((l) => l.worst)).toEqual([false, false, true]);
    expect(lines[2].color).toBe(C.bad);
    expect(new Set(lines.map((l) => l.color)).size).toBe(3);
  });

  const tm: Schemas["PlayTiming"] = {
    time: [1000, 2000, 3000, 4000],
    error: [-10, 10, 20, 0],
    result: [300, 300, 100, 300],
    trend: [null, 5, 5, null],
    window_300: 26,
    top: 22,
    length_ms: 61000,
    marks: [{ time: 2500, what: "miss", label: "00:02:500 miss: aim" }],
  };

  it("summarises the zoomed part of a play", () => {
    expect(rangeStats(tm, 0, 61000)).toEqual({ n: 4, mean: 5, ur: expect.closeTo(129.1, 1), marks: 1 });
    expect(rangeStats(tm, 1500, 2600)).toEqual({ n: 1, mean: 10, ur: null, marks: 1 });
  });

  it("shows map time as mm:ss and round error limits", () => {
    expect(mmss(75400)).toBe("01:15");
    const o = playTimingChart(tm, t) as AnyOption;
    expect((o.yAxis as { max: number }).max).toBe(30);
    expect((o.xAxis as { max: number }).max).toBe(61000);
  });
});

describe("goalsChart", () => {
  type Dot = { value: [number, number]; symbolOffset: [number, number]; label: { formatter: string; position: string; opacity: number; distance: number } };
  type Series = { name: string; data: unknown[]; symbol?: string; yAxisIndex?: number; labelLayout?: unknown; lineStyle: { color: string; opacity: number }; markLine?: { data: unknown[] } };
  type Axis = { name: string; min: number; max: number; interval: number; axisLabel: { customValues: number[] } };
  type Built = { baseOption: { xAxis: Axis & { type: string }; yAxis: Axis | Axis[]; series: Series[]; tooltip: { formatter: (p: unknown) => string } } };
  const day = (key: string) => new Date(`${key}T00:00`).getTime();
  const goal = (id: string, skill: string, label: string, target: number, deadline = "2026-12-20", unit: "score" | "stars" = "score") => ({
    goal_id: id,
    skill,
    label,
    unit,
    points: [{ day: "2026-11-20", score: target - (unit === "stars" ? 1 : 10) }],
    target: [{ day: "2026-11-20", score: target - (unit === "stars" ? 1 : 10) }, { day: deadline, score: target }],
  });
  const build = (history: Schemas["GoalHistory"][], options: Parameters<typeof goalsChart>[2] = {}) =>
    (goalsChart(history, t, { today: "2026-11-25", ...options }) as unknown as Built).baseOption;
  const diamonds = (o: Built["baseOption"]) => o.series.filter((s) => s.symbol === "diamond");
  const lines = (o: Built["baseOption"]) => o.series.filter((s) => s.symbol === "circle");
  const dot = (s: Series) => s.data[0] as Dot;

  it("puts a dot per day played and a named diamond for each goal on one timeline, with a dotted line to it from today", () => {
    const history = [
      {
        goal_id: "g1",
        skill: "speed",
        label: "Tapping speed",
        points: [{ day: "2026-10-18", score: 38 }, { day: "2026-10-20", score: null }, { day: "2026-10-23", score: 23 }],
        target: [{ day: "2026-10-24", score: 66 }, { day: "2026-11-07", score: 70 }],
      },
    ] as Schemas["GoalHistory"][];
    const o = build(history, { today: "2026-10-24" });
    expect(o.xAxis.type).toBe("time");
    // the plays, a day without a score left out
    expect(lines(o)[0].data).toEqual([[day("2026-10-18"), 38], [day("2026-10-23"), 23]]);
    const [target] = diamonds(o);
    expect(dot(target).value).toEqual([day("2026-11-07"), 70]);
    expect(dot(target).label.formatter).toBe("Tapping speed, 70");
    expect(target.markLine?.data).toEqual([[{ coord: [day("2026-10-24"), 70] }, { coord: [day("2026-11-07"), 70] }]]);
    expect(o.series.at(-1)?.markLine?.data).toEqual([{ xAxis: day("2026-10-24") }]);
    expect((o.yAxis as Axis).name).toBe("Score (0 to 100)");
    expect(o.tooltip.formatter([{ seriesName: "Tapping speed", value: [day("2026-10-18"), 38], marker: "" }])).toBe("<b>18 Oct 2026</b><br>Tapping speed: 38");
  });

  it("draws one line per skill, with a diamond for each of its goals", () => {
    const o = build([goal("a", "aim", "Jumps", 80, "2026-12-01"), goal("b", "aim", "Jumps", 90), goal("c", "stamina", "Stamina", 60)]);
    expect(lines(o).map((s) => s.name)).toEqual(["Jumps", "Stamina"]);
    expect(diamonds(o).map((s) => dot(s).value)).toEqual([[day("2026-12-01"), 80], [day("2026-12-20"), 90], [day("2026-12-20"), 60]]);
  });

  it("has no dotted line to a goal that is over or reached", () => {
    const o = build([goal("over", "aim", "Jumps", 80, "2026-11-22"), goal("done", "stamina", "Stamina", 60)], { reached: new Set(["done"]) });
    expect(diamonds(o).map((s) => s.markLine)).toEqual([undefined, undefined]);
    expect(dot(diamonds(o)[0]).label.position).toBe("right"); // near the start: its name doesn't run over the axis
  });

  it("fades every line and goal but the picked one's", () => {
    const history = [goal("a", "aim", "Jumps", 80), goal("b", "stamina", "Stamina", 60)];
    const o = build(history, { chosen: "b" });
    expect(lines(o).map((s) => s.lineStyle.opacity)).toEqual([0.2, 1]);
    expect(diamonds(o).map((s) => dot(s).label.opacity)).toEqual([0.2, 1]);
    // none picked, or a goal that is gone: all of them
    for (const chosen of [null, "gone"]) expect(lines(build(history, { chosen })).map((s) => s.lineStyle.opacity)).toEqual([1, 1]);
  });

  it("gives a skill the same colour whichever goals there are", () => {
    const color = (h: Schemas["GoalHistory"][]) => lines(build(h)).at(-1)?.lineStyle.color;
    expect(color([goal("b", "stamina", "Stamina", 60)])).toBe(color([goal("a", "aim", "Jumps", 80), goal("b", "stamina", "Stamina", 60)]));
  });

  it("sets goals close together on the same deadline side by side (a 4-week plan)", () => {
    const plan = [goal("a", "aim", "Jumps", 50), goal("b", "speed", "Tapping speed", 52), goal("c", "stamina", "Stamina", 54), goal("d", "sliders", "Sliders", 80)];
    const offsets = goalOffsets(plan, () => 5);
    expect(["a", "b", "c"].map((id) => offsets.get(id)?.offset)).toEqual([-24, 0, 24]);
    expect(offsets.get("a")?.spread).toBe(24);
    expect(offsets.get("d")).toEqual({ offset: 0, spread: 0 }); // far from the others
    const apart = goalOffsets([goal("a", "aim", "Jumps", 50), goal("b", "speed", "Tapping speed", 50, "2026-12-27")], () => 5);
    expect([apart.get("a")?.offset, apart.get("b")?.offset]).toEqual([0, 0]); // other deadlines
    const goals = diamonds(build(plan));
    expect(goals.every((s) => s.labelLayout === goalLabelLayout)).toBe(true);
    expect(goalLabelLayout({ labelRect: { x: 10, y: 20 } })).toMatchObject({ x: 10, y: 20, moveOverlap: "shiftY" });
    expect(dot(goals[0]).symbolOffset).toEqual([-24, 0]);
    // the labels (left of the diamonds) all start past the row of them: none covers one
    expect(new Set(goals.slice(0, 3).map((s) => dot(s).label.distance - dot(s).symbolOffset[0])).size).toBe(1);
  });

  it("puts goals in stars on a star axis, beside the scores when there are both (#129)", () => {
    const axis = build([goal("s", "speed", "Tapping speed", 7.3, "2026-12-01", "stars")]).yAxis as Axis;
    expect(axis.name).toBe("SR (star rating)");
    expect([axis.min, axis.max, axis.interval]).toEqual([6, 7.5, 0.5]);
    const both = build([goal("c", "consistency", "Consistency", 44), goal("s", "speed", "Tapping speed", 7.3, "2026-12-01", "stars")]);
    expect((both.yAxis as Axis[]).map((a) => a.name)).toEqual(["SR (star rating)", "Score (0 to 100)"]);
    expect(lines(both).map((s) => s.yAxisIndex)).toEqual([1, 0]);
  });

  it("marks at most a dozen days, however long the goals run", () => {
    for (const deadline of ["2026-12-01", "2027-02-01", "2027-11-20", "2036-11-20"]) {
      const { min, max, axisLabel } = build([goal("a", "aim", "Jumps", 80, deadline)]).xAxis;
      expect(axisLabel.customValues.length).toBeGreaterThan(2);
      expect(axisLabel.customValues.length).toBeLessThanOrEqual(12);
      expect(axisLabel.customValues.every((v) => v > min && v <= max)).toBe(true);
    }
  });
});

describe("progress charts", () => {
  const row = (key: string, extra: Partial<Schemas["PeriodRow"]> = {}): Schemas["PeriodRow"] => ({
    key,
    plays: 3,
    maps: 3,
    new_maps: 3,
    minutes: 10,
    comfort_stars: null,
    avg_stars: null,
    max_stars_passed: null,
    max_stars_fc: null,
    accuracy: 0.9,
    misses_per_100: 3,
    ur: null,
    stream_bpm: null,
    few_plays: true,
    skills: { aim: null },
    ...extra,
  });
  it("star rating by month: on a real timeline, the line dashed across months without plays", () => {
    const rows = [
      row("2017-11"),
      row("2021-07", { comfort_stars: 5.5 }),
      row("2021-08", { comfort_stars: 5.7 }),
      row("2024-11", { comfort_stars: 6.1, few_plays: false }),
    ];
    const o = (starsChart(rows, "month", t) as { baseOption: AnyOption }).baseOption;
    expect((o.xAxis as { type: string }).type).toBe("time");
    const series = o.series as { name: string; data: { value: [number, number | null]; itemStyle?: { color: string } }[] }[];
    const comfort = series.find((s) => s.name === "comfort level")!;
    expect(comfort.data.map((d) => d.value[1])).toEqual([5.5, 5.7, null, 6.1]);
    expect(comfort.data[0].value[0]).toBe(new Date(2021, 6, 1).getTime());
    expect(comfort.data.at(-1)?.itemStyle).toBeUndefined(); // enough plays: a filled point
    expect(comfort.data[0].itemStyle?.color).toBe(t.surface); // few plays: a hollow one
    const gap = series.find((s) => s.name === "comfort level, no plays")!;
    expect(gap.data.slice(0, 2)).toEqual([[new Date(2021, 7, 1).getTime(), 5.7], [new Date(2024, 10, 1).getTime(), 6.1]]);
  });

  it("star rating: round numbers on the axis, and room under the lowest value", () => {
    const o = (starsChart([row("2026-W51", { comfort_stars: 5.9, max_stars_passed: 9.3 }), row("2026-W52", { comfort_stars: 6.2 })], "week", t) as { baseOption: AnyOption }).baseOption;
    const y = o.yAxis as { min: number; axisLabel: { customValues: number[] } };
    expect(y.axisLabel.customValues.every(Number.isInteger)).toBe(true);
    expect(y.min).toBeLessThan(5.9);
  });
});


describe("judged bars", () => {
  const groups = judge([
    { label: "right", rate: 0.06, n: 900 },
    { label: "left", rate: 0.02, n: 1000 },
    { label: "up", rate: 0.3, n: 5 },
  ]);

  const option = (o: Parameters<typeof judgedBars>[0]) => (judgedBars(o, t) as { baseOption: AnyOption }).baseOption;

  it("colours a bar by what it says, and shows the few-notes one faint with a question mark", () => {
    const o = option({ groups, unit: "jumps", axisName: "Direction", count: (i) => `${i} of 9` });
    const bars = (o.series as { data: { itemStyle: { color: string }; label: { position: string } }[]; label: { formatter: (p: unknown) => string } }[])[0];
    const axis = o.xAxis as { data: string[]; axisLabel: { formatter: (l: string, i: number) => string } };
    expect(axis.data).toEqual(["right", "left", "up"]); // in their order
    expect(axis.axisLabel.formatter("right", 0)).toBe("right\n{count|0 of 9}");
    expect(bars.data[0].itemStyle.color).toBe(C.bad);
    expect(bars.label.formatter({ dataIndex: 2 })).toBe("30%?");
    // its share at the foot of a bar, on top of one too low to hold it
    expect(bars.data.map((d) => d.label.position)).toEqual(["insideBottom", "top", "insideBottom"]);
  });

  it("tells each bar's count and how it compares in its tooltip", () => {
    const o = option({ groups, unit: "jumps", describe: (l) => `jumps moving ${l}` });
    const tip = (o.tooltip as { formatter: (p: unknown) => string }).formatter([{ dataIndex: 0 }]);
    expect(tip).toContain("jumps moving right");
    expect(tip).toContain("900 jumps");
    expect(tip).toMatch(/× your average/);
    expect((o.tooltip as { formatter: (p: unknown) => string }).formatter([{ dataIndex: 2 }])).toContain("too few to tell");
  });

  it("leaves the counts out before they run into each other", () => {
    const media = (o: Parameters<typeof judgedBars>[0]) => (judgedBars(o, t) as { media: { query: { maxWidth: number } }[] }).media.map((m) => m.query.maxWidth);
    expect(media({ groups, unit: "jumps" })).toHaveLength(1);
    const [tight, narrow] = media({ groups: [...groups, ...groups, ...groups], unit: "jumps", count: String });
    expect(tight).toBeGreaterThan(narrow);
  });

  it("has even steps up to the top of its axis", () => {
    const step = (max: number, steps?: number) => (option({ groups, unit: "jumps", max, steps }).yAxis as { interval: number }).interval;
    expect([5, 7, 10, 15, 20, 30, 70, 100].map((max) => step(max))).toEqual([1, 1, 2, 5, 5, 10, 10, 20]);
    expect(step(30, 6)).toBe(5);
  });

  it("says its bars in words for a screen reader", () => {
    expect(judgedLabel("Missed by direction", groups)).toMatch(/^Missed by direction\. right 6\.0%, left 2\.0%, up 30%\. Average \d\.\d%$/);
  });
});
