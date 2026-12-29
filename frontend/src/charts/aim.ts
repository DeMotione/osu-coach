import type { Schemas } from "../api/client";
import { base, circle, valueAxis } from "./base";
import type { Option } from "./echarts";
import { alpha, C, chartTheme } from "./palette";

const PLUS = "path://M4,0H6V4H10V6H6V10H4V6H0V4H4Z";
/** How far from the circle's centre the chart reaches, in radii: sideways, and up and down. Its plot has their shape,
 * so a circle is round (the drawing is 1000 : 620, see .clicks in TabletHeat.css). */
const REACH = { x: 4, y: 272 / 112 };
const PLOT = { left: "5.2%", right: "5.2%", top: "3.87%", bottom: "8.39%" };
const GROUND = "#0e0f11"; // --drawing: dark in both themes, so the chart is always the dark one

/** Where clicks land, in circle radii (y down, as on screen); the circle and half its radius drawn in. */
export function clicksChart(c: Schemas["Clicks"]): Option {
  const t = chartTheme(true);
  const hits: [number, number][] = [];
  const misses: [number, number][] = [];
  c.x.forEach((x, i) => (c.hit[i] ? hits : misses).push([x, c.y[i]]));
  const few = c.drawn <= 300;
  const mean = c.summary?.mean_r ?? [null, null];
  const average = mean[0] !== null && mean[1] !== null ? [[mean[0], mean[1]]] : [];
  const axis = (reach: number, ticks: number[], name: (v: number) => string) => ({
    min: -reach,
    max: reach,
    axisLine: { show: false },
    axisLabel: { customValues: ticks, fontSize: 13, margin: 5, formatter: name },
    splitLine: { show: false },
  });
  const line = (from: [number, number], to: [number, number]) => [{ coord: from }, { coord: to }];
  const whole = (reach: number) => Array.from({ length: 2 * Math.floor(reach) + 1 }, (_, i) => i - Math.floor(reach));
  const lines = (zero: boolean) => ({
    type: "line",
    data: [],
    silent: true,
    z: 1,
    markLine: {
      silent: true,
      symbol: "none",
      animation: false,
      label: { show: false },
      lineStyle: { color: zero ? alpha(t.line, 0.55) : alpha(t.split, 0.6), type: "solid", width: 1.5 },
      data: [
        ...whole(REACH.x).filter((x) => (x === 0) === zero).map((x) => line([x, -REACH.y], [x, REACH.y])),
        ...whole(REACH.y).filter((y) => (y === 0) === zero).map((y) => line([-REACH.x, y], [REACH.x, y])),
      ],
    },
  });
  const ring = (r: number, dashed: boolean) => ({
    type: "line",
    data: circle(r),
    showSymbol: false,
    silent: true,
    lineStyle: { color: "#ffffff", width: dashed ? 1.5 : 3, type: dashed ? [5, 5] : "solid" },
    z: 4,
  });
  const cross = (size: number, color: string, z: number, edge = 0) => ({
    type: "scatter",
    data: average,
    symbol: PLUS,
    symbolSize: size,
    itemStyle: { color, opacity: 1, borderColor: color, borderWidth: edge },
    z,
    silent: true,
  });
  const option = base(t, {
    grid: { ...PLOT, outerBoundsMode: "none" },
    tooltip: { show: false },
    xAxis: valueAxis(t, axis(REACH.x, whole(REACH.x), (v) => (v === 0 ? "" : String(v)))),
    yAxis: valueAxis(t, { ...axis(REACH.y, whole(REACH.y), String), inverse: true }),
    series: [
      lines(false),
      lines(true),
      {
        name: "hit",
        type: "scatter",
        data: hits,
        symbolSize: few ? 7 : 4,
        itemStyle: { color: C.accent, opacity: few ? 0.75 : 0.42 },
        progressiveThreshold: 10_000, // more than the 4000 dots at most: drawn at once, on the one canvas with the rest
        silent: true,
        z: 2,
      },
      ring(1, false),
      ring(0.5, true),
      { name: "aim miss", type: "scatter", data: misses, symbolSize: 9, itemStyle: { color: C.bad, opacity: 1 }, silent: true, z: 5 },
      cross(22, GROUND, 6, 5),
      { ...cross(22, "#ffffff", 7), name: "average" },
      {
        // what the axes count, in the plot's corner
        type: "scatter",
        data: [[REACH.x, REACH.y]],
        symbolSize: 0,
        silent: true,
        z: 7,
        label: {
          show: true,
          position: "left",
          offset: [5, -10],
          color: t.muted,
          fontSize: 14,
          textBorderWidth: 3,
          textBorderColor: GROUND,
          formatter: c.view === "movement" ? "Circle radii, right is past the note" : "Circle radii",
        },
      },
    ],
  });
  // a wide chart (a large window): everything on it grows with it, as on the tablet beside it
  const dots = option.series as { name?: string; label?: unknown }[];
  const big = dots.map((s) => (s.name === "hit" ? { symbolSize: few ? 9 : 6 } : s.name === "aim miss" ? { symbolSize: 12 } : s.label ? { label: { fontSize: 18, offset: [5, -14] } } : {}));
  const words = { axisLabel: { fontSize: 18, margin: 10 } };
  return { baseOption: option, media: [{ query: { minWidth: 900 }, option: { xAxis: words, yAxis: words, series: big } }] };
}
