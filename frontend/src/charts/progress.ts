import type { Schemas } from "../api/client";
import { esc, isoDay } from "../lib/format";
import { goalNumber } from "../lib/goals";
import { dayLabel, lineParts, type Period, periodDays, periodStart, periodTicks, shiftPeriod, startLabel, timeline } from "../lib/progressTime";
import { base, DISPLAY_FONT, grid, timeAxis, tooltip, valueAxis } from "./base";
import type { Option } from "./echarts";
import { C, type ChartTheme } from "./palette";
import { params } from "./types";

type Row = Schemas["PeriodRow"];

/** Your comfort level and your hardest clean pass on a real timeline: solid between neighbouring periods, dashed over
 * the ones without plays. */
export function starsChart(all: Row[], period: Period, t: ChartTheme, today = new Date()): Option {
  const lines: [keyof Row, string, string][] = [
    ["max_stars_passed", "hardest clean pass", C.info],
    ["comfort_stars", "comfort level", C.accent],
  ];
  const byStart = new Map(all.map((r) => [periodStart(r.key)?.getTime(), r]));
  const points = lines.map(([key]) => timeline(all, period, (r) => r[key] as number | null));
  const times = points.flat().map((p) => p[0]);
  const values = points.flat().flatMap((p) => (p[1] === null ? [] : [p[1]]));
  const [first, last, low, high] = [Math.min(...times), Math.max(...times), Math.min(...values), Math.max(...values)];
  const side = (last - first) * 0.032 || 86_400_000; // room for the first and the last dot
  const interval = high - low > 6 ? 2 : high - low > 1.5 ? 1 : 0.5;
  const top = Math.ceil((high + interval * 0.1) / interval) * interval;
  const marks: number[] = [];
  for (let v = top; v > low - interval * 0.3; v -= interval) marks.unshift(v); // round numbers, though the axis starts just below the lowest value
  const baseOption = base(t, {
    grid: grid({ top: 8, right: 4 }),
    tooltip: tooltip(t, {
      trigger: "axis",
      formatter: (p: unknown) => {
        const ps = params(p).filter((x) => lines.some(([, name]) => name === x.seriesName) && Array.isArray(x.value) && (x.value as unknown[])[1] !== null);
        const r = ps.length ? byStart.get((ps[0].value as [number])[0]) : undefined;
        if (!r) return "";
        const head = `<b>${esc(periodDays(r.key, today))}</b>, ${r.plays} ${r.plays === 1 ? "play" : "plays"}${r.few_plays ? " (few: rough numbers)" : ""}`;
        return [head, ...ps.map((x) => `${x.marker ?? ""}${esc(x.seriesName ?? "")}: ${((x.value as [number, number])[1]).toFixed(2)}★`)].join("<br>");
      },
    }),
    xAxis: timeAxis(t, {
      min: first - side,
      max: last + side,
      axisLine: { show: false },
      axisLabel: { customValues: periodTicks(first, last, period, 5), formatter: (v: number) => startLabel(new Date(v), period, today), hideOverlap: true, margin: 12 },
    }),
    yAxis: valueAxis(t, {
      min: low - interval * 0.3,
      max: top,
      axisTick: { customValues: marks },
      axisLabel: { customValues: marks, margin: 14 },
    }),
    series: lines.flatMap(([, name, color], i) => [
      {
        name: `${name}, no plays`,
        type: "line",
        silent: true,
        symbol: "none",
        data: lineParts(points[i]).dashed.flatMap(([a, b]) => [a, b, [b[0], null]]),
        lineStyle: { color, width: 2, type: [2, 6], cap: "round", opacity: 0.75 },
      },
      {
        name,
        type: "line",
        symbol: "circle", // a hollow one: few plays, a rough number
        connectNulls: false,
        data: points[i].map(([time, v]) => ({ value: [time, v], ...(byStart.get(time)?.few_plays ? { itemStyle: { color: t.surface, borderColor: color, borderWidth: 2 } } : {}) })),
        symbolSize: 9,
        lineStyle: { color, width: 3 },
        itemStyle: { color },
      },
    ]),
  });
  // narrow (a phone): only the first, the middle and the last date fit
  return { baseOption, media: [{ query: { maxWidth: 380 }, option: { xAxis: { axisLabel: { customValues: periodTicks(first, last, period, 2) } } } }] } as Option;
}

type Goal = Schemas["GoalHistory"];

/** Where a goal is to be: its target at its deadline (the end of its path). */
const goalPoint = (h: Goal) => h.target.at(-1);

const DOT_GAP = 24; // px between goal diamonds side by side

/** Goal labels that would overlap move apart up or down (a line leads to the dot). Pinned where they are first: a label
 * left at its place beside the dot is put back there on the next redraw, losing the move. */
export const goalLabelLayout = (p: { labelRect: { x: number; y: number } }) => ({
  x: p.labelRect.x,
  y: p.labelRect.y,
  align: "left",
  verticalAlign: "top",
  moveOverlap: "shiftY",
});

/** Goal dots that would sit on each other (the same axis and deadline, targets closer than ``near`` in the axis' unit)
 * go side by side: each one's sideways ``offset`` (px) and the ``spread`` of its row each way from the middle. A 4-week
 * plan sets its goals on one day, with targets often a few points apart. */
export function goalOffsets(history: Goal[], near: (unit: string) => number): Map<string, { offset: number; spread: number }> {
  const groups = new Map<string, Goal[]>();
  for (const h of history) {
    const at = goalPoint(h);
    if (at === undefined || at.score === null) continue;
    const key = `${h.unit ?? "score"} ${at.day}`;
    groups.set(key, [...(groups.get(key) ?? []), h]);
  }
  const target = (h: Goal) => goalPoint(h)?.score ?? 0;
  const out = new Map<string, { offset: number; spread: number }>();
  for (const group of groups.values()) {
    group.sort((a, b) => target(a) - target(b));
    let cluster: Goal[] = [];
    const flush = () => {
      const spread = ((cluster.length - 1) / 2) * DOT_GAP;
      cluster.forEach((h, i) => out.set(h.goal_id, { offset: i * DOT_GAP - spread, spread }));
      cluster = [];
    };
    for (const h of group) {
      const last = cluster.at(-1);
      if (last && target(h) - target(last) >= near(h.unit ?? "score")) flush();
      cluster.push(h);
    }
    flush();
  }
  return out;
}

/** Each skill's colour on the Goals page, the same in the table and the chart whichever goals there are. */
const SKILL_COLORS: Record<string, string> = {
  aim: C.accent,
  flow_aim: C.good,
  speed: C.yellow,
  stamina: "#b99bff",
  accuracy: C.info,
  reading: "#4fd6c0",
  consistency: C.brown,
};

export const goalColor = (skill: string, t: ChartTheme): string => SKILL_COLORS[skill] ?? t.text; // sliders: white

const at = (day: string): number => periodStart(day)?.getTime() ?? NaN;
/** ``time`` moved by whole days (the clocks may change between them). */
const shift = (time: number, days: number): number => shiftPeriod(new Date(time), "day", days).getTime();

/** Days to mark from ``first`` to ``last`` (times): every 2, 4, 7, … days, so there are at most 11 steps. */
export function dayTicks(first: number, last: number): number[] {
  const count = Math.round((last - first) / 86_400_000);
  const step = [2, 4, 7, 14, 28, 56, 112].find((k) => count / k <= 11) ?? 224 * Math.ceil(count / (224 * 11));
  const out: number[] = [];
  for (let n = 2; n <= count; n += step) out.push(shift(first, n));
  return out;
}

/** The star axis: half stars (whole ones over a wide range) around everything it shows. */
export function starRange(values: number[]): { min: number; max: number; interval: number } {
  const [low, high] = values.length ? [Math.min(...values), Math.max(...values)] : [5, 6];
  const min = Math.max(0, Math.floor((low - 0.2) * 2) / 2);
  const max = Math.ceil((Math.max(high, low + 1) + 0.2) * 2) / 2;
  if (max - min <= 4) return { min, max, interval: 0.5 };
  const interval = max - min <= 10 ? 1 : 2;
  return { min: Math.floor(min / interval) * interval, max: Math.ceil(max / interval) * interval, interval };
}

const starImage = (color: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" width="48" height="48"><path fill="${color}" d="M10 1.2L12.7 7L19 7.8L14.3 12.1L15.6 18.4L10 15.2L4.4 18.4L5.7 12.1L1 7.8L7.3 7Z"/></svg>`)}`;

interface GoalsChartOptions {
  /** the goal picked in the table: the other lines and goals fade */
  chosen?: string | null;
  /** the goals reached: nothing left to go, so no line from today to them */
  reached?: ReadonlySet<string>;
  /** YYYY-MM-DD */
  today?: string;
}

/** The goal skills on a real timeline (two weeks are twice as wide as one): a line per skill (a dot per day played) and
 * a labelled diamond for each goal at its target and deadline, with a dotted line to it from today. Diamonds that would
 * sit on each other go side by side and labels that would overlap move apart. */
export function goalsChart(history: Goal[], t: ChartTheme, { chosen = null, reached, today = isoDay() }: GoalsChartOptions = {}): Option {
  // goals in stars (Star Levels, #129) on a star axis; scores on the 0–100 one
  const units = [...new Set(history.map((h) => h.unit ?? "score"))].sort((a, b) => (a === "stars" ? -1 : b === "stars" ? 1 : 0));
  const stars = starRange(history.filter((h) => h.unit === "stars").flatMap((h) => [...h.points, ...h.target.slice(-1)].flatMap((p) => (p.score === null ? [] : [p.score]))));
  const axis = (unit: string, i: number) =>
    valueAxis(t, {
      nameRotate: 90,
      nameGap: 62,
      position: i ? "right" : "left",
      axisLine: { show: false },
      ...(i ? { splitLine: { show: false } } : {}),
      ...(unit === "stars"
        ? {
            name: "SR (star rating)",
            ...stars,
            axisLabel: { margin: 12, formatter: (v: number) => `${v} {star|}`, rich: { star: { width: 12, height: 12, backgroundColor: { image: starImage(t.muted) } } } },
          }
        : { name: "Score (0 to 100)", min: 0, max: 100, interval: 20, axisLabel: { margin: 12 } }),
    });
  // one line per skill: a reached goal and the next one for the same skill share it
  const bySkill = new Map<string, Goal[]>();
  for (const h of history) bySkill.set(h.skill, [...(bySkill.get(h.skill) ?? []), h]);
  const picked = history.find((h) => h.goal_id === chosen);
  const shade = (on: boolean) => (!picked || on ? 1 : 0.2);
  // "close" diamonds: 5 points on the score axis, 5% of the stars shown on the star axis
  const offsets = goalOffsets(history, (unit) => (unit === "stars" ? (stars.max - stars.min) * 0.05 : 5));
  const days = history.flatMap((h) => [...h.points.filter((p) => p.score !== null), ...h.target.slice(-1)].map((p) => at(p.day)));
  const now = at(today);
  const first = shift(Math.min(now, ...days), -1);
  const last = Math.max(shift(now, 14), shift(Math.max(now, ...days), 1));
  const ticks = dayTicks(first, last);
  const every = (n: number) => ticks.filter((_, i) => i % n === 0);
  const label = (v: number, unit: string) => `${goalNumber(v, unit === "stars" ? "stars" : "score", 2)}${unit === "stars" ? "★" : ""}`;
  const yAxisIndex = (unit: string) => (units.length > 1 ? { yAxisIndex: units.indexOf(unit === "stars" ? "stars" : "score") } : {});
  const unitOf = new Map(history.map((h) => [h.label, h.unit ?? "score"]));

  const lines = [...bySkill.values()].map((goals) => {
    const g = goals[0];
    const color = goalColor(g.skill, t);
    const opacity = shade(g.skill === picked?.skill);
    return {
      name: g.label,
      type: "line",
      z: opacity === 1 ? 4 : 3,
      data: g.points.filter((p) => p.score !== null).map((p) => [at(p.day), p.score]),
      symbol: "circle",
      symbolSize: 12,
      showAllSymbol: true,
      lineStyle: { color, width: 4, opacity },
      itemStyle: { color, opacity },
      ...yAxisIndex(g.unit ?? "score"),
    };
  });
  const goals = history.flatMap((g) => {
    const point = goalPoint(g);
    if (point === undefined || point.score === null) return [];
    const unit = g.unit ?? "score";
    const color = goalColor(g.skill, t);
    const opacity = shade(g.goal_id === picked?.goal_id);
    const { offset, spread } = offsets.get(g.goal_id) ?? { offset: 0, spread: 0 };
    const when = at(point.day);
    // names closer than this may be moved apart: a line leads back from each
    const near = unit === "stars" ? (stars.max - stars.min) * 0.12 : 12;
    const crowded = history.some((h) => h !== g && (h.unit ?? "score") === unit && Math.abs((goalPoint(h)?.score ?? Infinity) - point.score!) < near);
    const right = when < now; // over: its name goes where there is room, away from the axis
    return [
      {
        name: `${g.label} goal`,
        type: "line",
        z: 5,
        data: [
          {
            value: [when, point.score],
            symbolOffset: [offset, 0],
            label: {
              show: true,
              position: right ? "right" : "left",
              distance: 9 + spread + (right ? -offset : offset), // past the whole row of diamonds, not over one of them
              formatter: `${g.label}, ${goalNumber(point.score, unit)}`,
              color,
              opacity,
              fontFamily: DISPLAY_FONT,
              fontSize: 16,
              fontWeight: 600,
              backgroundColor: opacity === 1 ? (t.dark ? "#1a1b1e" : t.surface) : "transparent",
              padding: [3, 8],
              borderRadius: 4,
            },
          },
        ],
        symbol: "diamond",
        symbolSize: 22,
        itemStyle: { color, opacity },
        lineStyle: { color, opacity },
        labelLayout: goalLabelLayout,
        labelLine: { show: crowded, lineStyle: { color, width: 1, opacity: 0.7 * opacity } },
        ...(when > now && !reached?.has(g.goal_id)
          ? {
              markLine: {
                silent: true,
                symbol: "none",
                z: 1,
                label: { show: false },
                lineStyle: { color, width: 2, type: [1, 7], cap: "round", opacity },
                data: [[{ coord: [now, point.score] }, { coord: [when, point.score] }]],
              },
            }
          : {}),
        ...yAxisIndex(unit),
      },
    ];
  });
  const todayLine = {
    name: "Today",
    type: "line",
    data: [],
    markLine: {
      silent: true,
      symbol: "none",
      z: 2,
      label: { show: true, position: "end", distance: 8, formatter: "Today", color: t.text, fontFamily: DISPLAY_FONT, fontSize: 15, fontWeight: 600 },
      lineStyle: { color: t.text, width: 2, type: [6, 4] },
      data: [{ xAxis: now }],
    },
  };
  const right = units.length > 1 ? 92 : 36;
  return {
    baseOption: base(t, {
      grid: { left: 92, right, top: 44, bottom: 78, outerBoundsMode: "none" },
      tooltip: tooltip(t, {
        trigger: "axis",
        axisPointer: { lineStyle: { color: t.line } },
        formatter: (p: unknown) => {
          const ps = params(p).filter((x) => Array.isArray(x.value) && (x.value as unknown[])[1] !== null);
          if (!ps.length) return "";
          const day = new Date((ps[0].value as [number])[0]);
          return [
            `<b>${dayLabel(day)} ${day.getFullYear()}</b>`,
            ...ps.map((x) => `${x.marker ?? ""}${esc(x.seriesName ?? "")}: ${label((x.value as [number, number])[1], unitOf.get((x.seriesName ?? "").replace(/ goal$/, "")) ?? "score")}`),
          ].join("<br>");
        },
      }),
      xAxis: timeAxis(t, {
        name: "Day",
        nameGap: 48,
        min: first,
        max: last,
        axisLine: { show: false },
        axisLabel: { customValues: ticks, margin: 16, formatter: (v: number) => startLabel(new Date(v), "day", new Date(now)) },
      }),
      yAxis: units.length > 1 ? units.map(axis) : axis(units[0] ?? "score", 0),
      series: [...lines, ...goals, todayLine],
    }),
    media: [
      { query: { maxWidth: 900 }, option: { xAxis: { axisLabel: { customValues: every(2) } } } },
      { query: { maxWidth: 480 }, option: { grid: { left: 78, right: units.length > 1 ? 78 : 16 }, xAxis: { axisLabel: { customValues: every(5) } } } },
    ],
  } as Option;
}
