/**
 * Bars of groups judged against your usual miss rate (lib/verdict): red = clearly worse, green = clearly better,
 * grey = as usual, faint with a "?" = too few notes to tell; a dashed white line at your average. Each bar has its share
 * at its foot, its own count in its tooltip.
 */
import { esc } from "../lib/format";
import { share, times, type Judged } from "../lib/verdict";
import { base, categoryAxis, DISPLAY_FONT, grid, niceMax, tooltip, valueAxis } from "./base";
import type { Option } from "./echarts";
import { C, type ChartTheme, faded, INK, neutral } from "./palette";
import { params } from "./types";

export interface JudgedBars {
  groups: Judged[];
  /** what the groups count: "jumps", "notes", "sliders" */
  unit: string;
  /** the name of the groups' axis: "Distance" */
  axisName?: string;
  /** how a group is named in its tooltip: "jumps moving right" */
  describe?: (label: string) => string;
  /** a second line under a group's name, e.g. its counts "5 of 68" (left out on narrow charts); by the group's place */
  count?: (index: number) => string;
  /** one more line in a group's tooltip; by the group's place */
  detail?: (index: number) => string;
  /** the top of the axis in %, to compare several charts on one scale; else from the bars */
  max?: number;
  /** about how many steps the miss-rate axis has: more for a tall chart */
  steps?: number;
  /** the widest a bar gets, px */
  barMax?: number;
}

/** A bar's colour for what it says. */
export function standingColor(g: Judged, t: ChartTheme): string {
  switch (g.standing) {
    case "worse":
      return C.bad;
    case "better":
      return C.good;
    case "few":
      return faded(neutral(t), 0.14, t.surface);
    default:
      return C.muted;
  }
}

/** What the bars show, for a screen reader: "Missed by approach rate. AR 9 1.0%, AR 10 2.4%. Average 2.1%". */
export function judgedLabel(what: string, groups: Judged[]): string {
  const usual = groups.find((g) => g.usual !== null)?.usual ?? null;
  const bars = groups.filter((g) => g.rate !== null).map((g) => `${g.label} ${share(g.rate)}`);
  return `${what}. ${bars.join(", ")}${usual === null ? "" : `. Average ${share(usual)}`}`;
}

/** The room a bar needs, px: for its count "1,442 of 45,091", for its name. */
const COUNT_WIDTH = 128;
const NAME_WIDTH = 55;

/** Even steps for an axis up to ``top`` %, about ``steps`` of them. */
function evenStep(top: number, steps: number): number | undefined {
  const fits = [1, 2, 5, 10, 20].filter((s) => top % s === 0);
  return fits.find((s) => top / s <= steps + 1) ?? fits.at(-1);
}

/** The top of the miss-rate axis over these shares (0–1), in %. */
export function rateMax(rates: (number | null)[]): number {
  const max = Math.max(...rates.map((r) => (r ?? 0) * 100), 1);
  return niceMax(max, max > 16 ? 10 : max > 8 ? 5 : 1, 1.05, 100);
}

export function judgedBars({ groups, unit, axisName, describe, count, detail, max, steps = 4, barMax = 92 }: JudgedBars, t: ChartTheme): Option {
  const usual = groups.find((g) => g.usual !== null)?.usual ?? null;
  const top = max ?? rateMax([...groups.map((g) => g.rate), usual]);
  const text = (g: Judged) => (g.standing === "few" ? (g.rate === null ? "–" : `${share(g.rate)}?`) : share(g.rate));
  const values = groups.map((g) => {
    // a bar lower than its text: the text stands on it
    const low = (g.rate ?? 0) * 100 < top * 0.09;
    const dark = g.standing === "worse" || g.standing === "better";
    return {
      value: g.rate === null ? 0 : +(g.rate * 100).toFixed(2),
      itemStyle: { color: standingColor(g, t), borderRadius: [4, 4, 0, 0] },
      label: { position: low ? "top" : "insideBottom", color: low ? t.text : g.standing === "few" ? t.muted : dark ? INK : "#ffffff" },
    };
  });
  const option = base(t, {
    grid: grid({ left: 4, right: 4, top: 12, bottom: 2 }),
    tooltip: tooltip(t, {
      trigger: "axis",
      axisPointer: { type: "shadow", z: 0, shadowStyle: { color: t.split, opacity: 0.6 } }, // behind the bars, as on Tapping
      formatter: (p: unknown) => {
        const g = groups[params(p)[0].dataIndex];
        const name = esc(describe ? describe(g.label) : g.label);
        const n = `${Math.round(g.n)} ${unit}`;
        if (g.rate === null) return `<b>${name}</b><br>no ${unit}`;
        const more = detail ? `<br>${esc(detail(groups.indexOf(g)))}` : "";
        if (g.standing === "few") return `<b>${name}</b><br>${share(g.rate)} missed · only ${n}: too few to tell${more}`;
        const vs = g.ratio !== null ? `<br>${times(g.ratio)} your average (${share(g.usual)})` : "";
        return `<b>${name}</b><br>${share(g.rate)} missed · ${n}${more}${vs}`;
      },
    }),
    xAxis: categoryAxis(
      t,
      groups.map((g) => g.label),
      {
        name: axisName,
        nameGap: count ? 48 : 30,
        axisLabel: {
          color: t.text,
          interval: 0,
          ...(count
            ? { formatter: (label: string, i: number) => `${label}\n{count|${count(i)}}`, lineHeight: 20, rich: { count: { color: t.muted, fontSize: 13, lineHeight: 18 } } }
            : {}),
        },
      },
    ),
    yAxis: valueAxis(t, {
      min: 0,
      max: top,
      interval: evenStep(top, steps),
      axisLine: { show: false },
      axisLabel: { formatter: (v: number) => `${v}%` },
      name: "Missed (%)",
      nameGap: 46,
      nameRotate: 90,
    }),
    series: [
      {
        type: "bar",
        barCategoryGap: "24%",
        barMaxWidth: barMax,
        data: values,
        label: { show: true, distance: 4, fontSize: 16, fontWeight: 600, fontFamily: DISPLAY_FONT, formatter: (p: unknown) => text(groups[params(p)[0].dataIndex]) },
        // the dashed line at your average; the legend under the chart says what it is
        markLine:
          usual === null
            ? undefined
            : {
                silent: true,
                symbol: "none",
                lineStyle: { color: t.text, type: [5, 4], width: 2 },
                label: { show: false },
                data: [{ yAxis: +(usual * 100).toFixed(2) }],
              },
      },
    ],
  });
  // narrow for its bars: smaller, and a group's name without its counts; the counts go first
  const crowded = groups.length > 7;
  const narrow = { series: [{ label: { fontSize: crowded ? 10 : 12 } }], xAxis: { nameGap: 28, axisLabel: { fontSize: 12, formatter: "{value}" } } };
  const tight = { series: [{ label: { fontSize: 12 } }], xAxis: { nameGap: 30, axisLabel: { formatter: "{value}" } } };
  const under = (width: number, change: Record<string, unknown>) => ({ query: { maxWidth: Math.round(groups.length * width) + 60 }, option: change });
  return { baseOption: option, media: [...(count ? [under(COUNT_WIDTH, tight)] : []), under(NAME_WIDTH, narrow)] };
}
