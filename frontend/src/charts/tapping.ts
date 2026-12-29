import type { Schemas } from "../api/client";
import { esc } from "../lib/format";
import { groupWords, streamSpeedFacts } from "../lib/tappingWords";
import { base, categoryAxis, DISPLAY_FONT, grid, refLine, tooltip, valueAxis } from "./base";
import type { Option } from "./echarts";
import { C, type ChartTheme, INK, RESULT_COLORS } from "./palette";
import { params } from "./types";

export type TimingScale = "normal" | "zoom" | "log";

/** A round step that covers ``max`` in at most five. */
function step(max: number): number {
  const unit = 10 ** Math.floor(Math.log10(max / 5));
  return (([1, 2, 3, 4, 5, 6, 8].find((n) => n * unit * 5 >= max) ?? 10) * unit);
}

const thousands = (v: number) => (v >= 1000 ? `${Number((v / 1000).toFixed(1))}k` : `${Number(v.toFixed(v < 10 ? 1 : 0))}`);

/** An option with overrides for a chart at most so wide (px, the widest first); a wider one has the option as it is. */
const byWidth = (option: Record<string, unknown>, wide: Option, ...narrower: [number, Option][]): Option => ({
  baseOption: option,
  media: [...narrower.map(([maxWidth, narrow]) => ({ query: { maxWidth }, option: narrow })), { option: wide }],
});

/** How early or late each hit was, stacked by result (300 / 100 / 50), with a pink line at the average. The page shows
 * the numbers of the place the mouse is on (tappingWords' timingAt), so there is no tooltip. */
export function timingChart(h: Schemas["TimingHistogram"], scale: TimingScale, zoomShare: number, t: ChartTheme): Option {
  // each result's bar stands on the axis, as tall as it and the better ones together, behind theirs: ECharts' own
  // stacks lose what stands on an empty bar on a log scale
  const series = ([
    ["50", h.n50, h.n300.map((v, i) => v + h.n100[i] + h.n50[i]), RESULT_COLORS[50]],
    ["100", h.n100, h.n300.map((v, i) => v + h.n100[i]), RESULT_COLORS[100]],
    ["300", h.n300, h.n300, RESULT_COLORS[300]],
  ] as const).map(([name, own, upTo, color]) => ({
    name,
    type: "bar",
    barGap: "-100%",
    barCategoryGap: "8%",
    data: upTo.map((v, i) => (own[i] > 0 ? v : null)),
    itemStyle: { color },
  }));
  const peak = Math.max(...h.centers.map((_, i) => h.n300[i] + h.n100[i] + h.n50[i]), 1);
  const top = scale === "zoom" ? (peak * zoomShare) / 100 : step(peak) * Math.ceil(peak / step(peak));
  const half = h.centers.length > 1 ? (h.centers[1] - h.centers[0]) / 2 : 1.5;
  const from = (h.centers[0] ?? 0) - half;
  const to = (h.centers.at(-1) ?? 0) + half;
  const option = base(t, {
    grid: grid({ left: 0, right: 0, top: 10, bottom: 0 }),
    tooltip: { trigger: "axis", showContent: false, axisPointer: { type: "line", lineStyle: { color: t.text, width: 2, type: "solid" } } },
    xAxis: [
      categoryAxis(t, h.centers, { axisLabel: { show: false } }),
      // the milliseconds themselves: the bars' axis only knows their places
      valueAxis(t, {
        position: "bottom",
        min: from,
        max: to,
        interval: 30,
        splitLine: { show: false },
        axisLine: { show: false },
        axisPointer: { show: false },
        axisLabel: { showMinLabel: false, showMaxLabel: false, formatter: (v: number) => (v > 0 ? `+${v}` : `${v}`) },
      }),
    ],
    yAxis: valueAxis(t, {
      name: "Hit count",
      nameGap: 46,
      nameRotate: 90,
      axisLine: { show: false },
      axisLabel: { formatter: thousands },
      axisPointer: { show: false },
      ...(scale === "log" ? { type: "log", min: 1, max: 10 ** Math.max(1, Math.ceil(Math.log10(peak))) } : { min: 0, max: top, interval: scale === "zoom" ? top / 5 : step(peak) }),
    }),
    series: [
      ...series,
      {
        name: "average",
        type: "line",
        xAxisIndex: 1,
        data: [],
        markLine: h.mean === null ? undefined : refLine(t, { xAxis: h.mean }, C.accent, { lineStyle: { width: 2, type: [6, 5] } }),
      },
    ],
  });
  return byWidth(option, { xAxis: [{}, { interval: 30 }] }, [420, { xAxis: [{}, { interval: 60 }] }]);
}

/** UR at each stream speed, one bar per 10 BPM: red = a weak spot (UR clearly above what your other speeds lead to
 * expect, the dashed line), blue = the lowest UR of all, a dashed green line where your streams are clean up to. A
 * speed with too few notes to tell is left out. Misses and your best play are in the tooltip. */
export function streamSpeedChart(sp: Schemas["StreamSpeed"], t: ChartTheme): Option {
  const { rows, best } = streamSpeedFacts(sp);
  const cats = rows.map((r) => String(r.bpm));
  const clean = cleanAt(sp);
  const place = best ? rows.indexOf(best) : -1;
  // "Best control" is wider than its bar: it reaches over the lower of the two beside it
  const beside = (i: number) => (i < 0 ? 0 : (rows[i]?.ur ?? 0));
  const toLeft = place === rows.length - 1 || (place > 0 && beside(place - 1) <= beside(place + 1));
  const option = base(t, {
    grid: grid({ left: 0, right: 0, top: 28, bottom: 2 }),
    tooltip: tooltip(t, {
      trigger: "axis",
      axisPointer: { type: "shadow", z: 0, shadowStyle: { color: t.split, opacity: 0.6 } },
      formatter: (p: unknown) => {
        const r = rows[params(p)[0].dataIndex];
        const f = (v: number | null, k = 100, d = 1) => (v === null ? "–" : (v * k).toFixed(d));
        return (
          `<b>${r.bpm} to ${r.bpm + 9} BPM</b> · ${Math.round(r.objects)} notes` +
          `<br>UR ${f(r.ur, 1, 0)}${r.ur_trend !== null ? ` · expected ${f(r.ur_trend, 1, 0)}` : ""}` +
          (r.ur_best !== null ? ` · your best play ${f(r.ur_best, 1, 0)}` : "") +
          `<br>missed: ${f(r.tap_miss_rate)}% by tapping, ${f(r.speed_aim_rate)}% by the cursor falling behind` +
          (r.weak ? "<br><b>weak spot</b>: your timing spreads clearly more here" : "")
        );
      },
    }),
    xAxis: categoryAxis(t, cats, { name: "BPM", nameGap: 28, axisLabel: { color: t.text } }),
    yAxis: valueAxis(t, { name: "UR (unstable rate)", nameGap: 42, nameRotate: 90, min: 0, axisLine: { show: false } }),
    series: [
      {
        name: "UR",
        type: "bar",
        barCategoryGap: "24%",
        barMaxWidth: 110,
        data: rows.map((r) => {
          const color = r === best ? C.info : r.weak ? C.bad : C.muted;
          return { value: r.ur, itemStyle: { color, borderRadius: [4, 4, 0, 0] }, label: { color: color === C.muted ? "#ffffff" : INK } };
        }),
        label: {
          show: true,
          position: "insideBottom",
          distance: 5,
          fontSize: 16,
          fontWeight: 600,
          fontFamily: DISPLAY_FONT,
          formatter: (p: unknown) => `${Math.round(rows[params(p)[0].dataIndex].ur ?? 0)}`,
        },
        markLine: clean
          ? {
              silent: true,
              symbol: "none",
              z: 6,
              lineStyle: { color: C.good, type: [6, 5], width: 2, shadowColor: INK, shadowBlur: 2 },
              label: {
                show: true,
                formatter: `Clean up to about ${Math.round(sp.comfort_bpm!)} BPM`,
                color: C.good,
                fontSize: 15,
                fontWeight: 600,
                fontFamily: DISPLAY_FONT,
                position: "start",
                align: rows.findIndex((r) => String(r.bpm) === clean) < rows.length / 2 ? "left" : "right",
                verticalAlign: "top",
                padding: [0, 10],
              },
              // from above the plot down to just over the bar's number
              data: [[{ xAxis: clean, y: 5 }, { xAxis: clean, yAxis: Math.max(...rows.map((r) => r.ur ?? 0)) * 0.12 }]],
            }
          : undefined,
      },
      {
        // the same bars unseen, for the words over the best one
        name: "best",
        type: "bar",
        silent: true,
        barGap: "-100%",
        barCategoryGap: "24%",
        barMaxWidth: 110,
        itemStyle: { color: "transparent" },
        data: rows.map((r) => (r === best ? r.ur : null)),
        label: { show: true, position: "top", formatter: "Best control", color: C.info, fontSize: 15, fontWeight: 600, fontFamily: DISPLAY_FONT, textBorderColor: t.surface, textBorderWidth: 3 },
        // (beside the green line if that runs through the same bar)
        labelLayout: ({ rect }: { rect: { x: number; y: number; width: number } }) => ({
          x: clean === String(best?.bpm) ? rect.x + rect.width / 2 + (toLeft ? -8 : 8) : toLeft ? rect.x + rect.width : rect.x,
          y: rect.y - 5,
          align: toLeft ? "right" : "left",
          verticalAlign: "bottom",
        }),
      },
      {
        name: "expected",
        type: "line",
        z: 5,
        showSymbol: false,
        connectNulls: true,
        data: rows.map((r) => r.ur_trend),
        lineStyle: { color: t.text, type: [6, 5], width: 2 },
        itemStyle: { color: t.text },
      },
    ],
  });
  // narrow bars: smaller numbers in them, then none; the legend names the blue one
  const labels = (numbers: object, words: boolean) => ({ series: [{ label: numbers }, { label: { show: words } }, {}] });
  return byWidth(
    option,
    labels({ show: true, fontSize: 16 }, true),
    [60 + rows.length * 42, labels({ show: true, fontSize: 12 }, false)],
    [60 + rows.length * 26, labels({ show: false }, false)],
  );
}

/** The bar your streams are clean up to, by its name on the axis (null: not known, or its speed isn't shown). */
export function cleanAt(sp: Schemas["StreamSpeed"]): string | null {
  const bpm = sp.comfort_bpm;
  if (bpm === null) return null;
  const bin = streamSpeedFacts(sp).rows.find((r) => bpm >= r.bpm && bpm < r.bpm + 10);
  return bin ? String(bin.bpm) : null;
}

/** One line of a stamina chart: a group of streams, its name in words and its colour. */
export interface StaminaLine {
  group: string;
  label: string;
  color: string;
  /** the speed where stamina gives in most */
  worst: boolean;
}

/** Colours easy to tell apart; red is left for the speed that gives in most. */
const LENGTH_COLORS = [C.good, C.info, C.accent];
const speedColors = (t: ChartTheme) => [C.cyan, C.accent, C.info, C.purple, C.yellow, C.good, t.text, C.brown];

/** The groups from short to long, or slow to fast (as numbers: "90" before "120"). */
const inOrder = (groups: string[]) => [...new Set(groups)].sort((a, b) => Number.parseFloat(a) - Number.parseFloat(b));

export const lengthLines = (fb: Schemas["FallBehind"]): StaminaLine[] =>
  inOrder(fb.curves.map((p) => p.group)).map((group, i) => ({ group, label: groupWords(group), color: LENGTH_COLORS[i % LENGTH_COLORS.length], worst: false }));

export function speedLines(fb: Schemas["FallBehind"], t: ChartTheme): StaminaLine[] {
  const colors = speedColors(t);
  return inOrder(fb.by_speed.map((p) => p.group)).map((group, i) => {
    const worst = group === fb.worst_speed;
    return { group, label: groupWords(group).replace(" BPM", ""), color: worst ? C.bad : colors[i % colors.length], worst };
  });
}

/** The note numbers' axis: a name every 30 notes (fewer when all streams are short). */
function notesAxis(t: ChartTheme, positions: number[]) {
  const last = Math.max(...positions, 8) + 5;
  return valueAxis(t, {
    name: "Notes",
    nameGap: 28,
    min: 0,
    max: last,
    interval: last > 60 ? 30 : last > 30 ? 10 : 5,
    axisLabel: { showMaxLabel: false },
    splitLine: { show: false },
  });
}

const some = (v: number | null, digits = 1) => (v === null ? "–" : v.toFixed(digits));

/** Precision through long streams: average error per 4 notes, one line per stream length. */
export function fallBehindChart(fb: Schemas["FallBehind"], t: ChartTheme): Option {
  return base(t, {
    grid: grid({ left: 0, right: 14, top: 10, bottom: 2 }),
    tooltip: tooltip(t, {
      trigger: "item",
      formatter: (p: unknown) => {
        const q = params(p)[0];
        const pt = fb.curves.filter((c) => c.group === q.seriesName)[q.dataIndex];
        return `<b>${esc(groupWords(pt.group))}</b>, notes ${pt.pos} to ${pt.pos + 3}<br>${some(pt.abs_err)} ms off on average (${some(pt.err)} ms early or late), ${some(pt.miss_rate === null ? null : pt.miss_rate * 100)}% missed, ${pt.n} hits`;
      },
    }),
    xAxis: notesAxis(t, fb.curves.map((c) => c.pos)),
    yAxis: valueAxis(t, { name: "Milliseconds (ms)", nameGap: 42, nameRotate: 90, min: 0, axisLine: { show: false } }),
    series: lengthLines(fb).map(({ group, color }, i) => ({
      name: group,
      type: "line",
      data: fb.curves.filter((c) => c.group === group).map((c) => [c.pos, c.abs_err]),
      symbol: "circle",
      symbolSize: 10,
      lineStyle: { width: 3.5, cap: "round", join: "round" },
      itemStyle: { color, borderWidth: 0 },
      markLine: i === 0 && fb.start_note ? refLine(t, { xAxis: fb.start_note }, C.bad, { lineStyle: { width: 2, type: [6, 5] } }) : undefined,
    })),
  });
}

/** The same per 30-BPM speed, as a share of the time between notes (fair across speeds). */
export function fallBehindSpeedChart(fb: Schemas["FallBehind"], t: ChartTheme): Option {
  return base(t, {
    grid: grid({ left: 0, right: 14, top: 10, bottom: 2 }),
    tooltip: tooltip(t, {
      trigger: "item",
      formatter: (p: unknown) => {
        const q = params(p)[0];
        const pt = fb.by_speed.filter((c) => c.group === q.seriesName)[q.dataIndex];
        return `<b>${esc(groupWords(pt.group))}</b>, notes ${pt.pos} to ${pt.pos + 3}<br>${some(pt.rel_err, 0)}% of the time between notes (${some(pt.abs_err)} ms), ${some(pt.miss_rate === null ? null : pt.miss_rate * 100)}% missed, ${pt.n} hits`;
      },
    }),
    xAxis: notesAxis(t, fb.by_speed.map((c) => c.pos)),
    yAxis: valueAxis(t, { name: "Percent (%)", nameGap: 50, nameRotate: 90, min: 0, axisLine: { show: false }, axisLabel: { formatter: "{value}%" } }),
    series: speedLines(fb, t).map(({ group, color, worst }) => ({
      name: group,
      type: "line",
      z: worst ? 4 : 2,
      data: fb.by_speed.filter((c) => c.group === group).map((c) => [c.pos, c.rel_err]),
      symbol: "circle",
      symbolSize: worst ? 11 : 8,
      lineStyle: { width: worst ? 4.5 : 2.5, cap: "round", join: "round" },
      itemStyle: { color, borderWidth: 0 },
    })),
  });
}
