/** Chart colours (the same in light and dark: they read on both). The osu! accents: pink, blue, purple, yellow, lime.
 * They are the `--chart-*` tokens of `styles/tokens.css` too (held equal by palette.test.ts), for the CSS of chart keys. */
export const C = {
  accent: "#ff66aa",
  good: "#8fd14f",
  bad: "#ff3d4a",
  muted: "#6d717b",
  info: "#66ccff",
  missRed: "#ff3d4a",
  warn: "#ffc83d",
  yellow: "#ffc83d",
  purple: "#aa88ff",
  orange: "#ff8e5d",
  cyan: "#2fd3df",
  brown: "#c39a8c",
} as const;

/** Dark text on a bright bar, and the outline of a marker on a plot: the darkest neutral of the CSS tokens. */
export const INK = "#141414";

/** Lines / bars of several series, in order. */
export const SERIES = [C.accent, C.info, C.purple, C.yellow, C.good, C.orange, C.cyan, C.brown];

/** Hit results as in the game: 300 blue, 100 green, 50 yellow. */
export const RESULT_COLORS: Record<number, string> = { 300: C.info, 100: C.good, 50: C.yellow };

export interface ChartTheme {
  dark: boolean;
  text: string;
  muted: string;
  line: string;
  split: string;
  tooltipBg: string;
  tooltipBorder: string;
  surface: string;
  heatLow: string;
}

/** Mirrors `--text`, `--muted`, `--surface` (the card) and `--raised` of `styles/tokens.css` (true neutrals). */
export function chartTheme(dark: boolean): ChartTheme {
  return dark
    ? {
        dark,
        text: "#f4f4f5",
        muted: "#c3c5ca",
        line: "#7d818b",
        split: "#3a3d45",
        tooltipBg: "#3a3e46",
        tooltipBorder: "#3a3e46",
        surface: "#222429",
        heatLow: "rgba(255,255,255,0.09)",
      }
    : {
        dark,
        text: "#4b4f5a",
        muted: "#5f636f",
        line: "#8b909d",
        split: "#dfe1e8",
        tooltipBg: "#ffffff",
        tooltipBorder: "#dfe1e8",
        surface: "#ffffff",
        heatLow: "rgba(0,0,0,0.06)",
      };
}

/** Score colour of a 0–100 skill score (Overview): green ≥ 55, red ≤ 45, blue between, grey without one. */
export function scoreColor(score: number | null | undefined): string {
  if (score === null || score === undefined || !Number.isFinite(score)) return C.muted;
  return score >= 55 ? C.good : score <= 45 ? C.bad : C.info;
}

/** A ``#rrggbb`` colour faded to ``a`` (0–1) over the background ``bg`` (``#rrggbb``), as an opaque ``rgb()``: looks like
 * ``alpha(hex, a)`` on that background, but nothing behind it (grid lines) shows through. */
export function faded(hex: string, a: number, bg: string): string {
  const ch = (h: string, i: number) => parseInt(h.slice(1 + 2 * i, 3 + 2 * i), 16);
  const mix = [0, 1, 2].map((i) => Math.round(ch(hex, i) * a + ch(bg, i) * (1 - a)));
  return `rgb(${mix.join(",")})`;
}

/** The neutral a grey mark is {@link faded} from: black on light, white on dark. */
export function neutral(t: ChartTheme): string {
  return t.dark ? "#ffffff" : "#000000";
}

/** A ``#rrggbb`` colour at opacity ``a`` (0–1) as ``rgba()``. */
export function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Mix the accent into the low heat colour by ``t`` (0–1): heat map cells. */
export function heat(t: number, theme: ChartTheme): string {
  const k = Math.max(0, Math.min(1, t));
  const a = 0.12 + 0.88 * k;
  return theme.dark ? `rgba(255,102,170,${a.toFixed(3)})` : `rgba(190,46,110,${(a * 0.9).toFixed(3)})`;
}

/** The tones of the Aim page's hex maps (#199): grey where nothing stands out, turning pink as a spot gets hot
 * (``hot`` 0–1), or blue on the map of underaim, so it isn't taken for the overaim's beside it — no other colour. */
export function hexTone(hot: number, theme: ChartTheme, tone: "pink" | "blue" = "pink"): string {
  const grey = theme.dark ? "#333336" : "#dadadd";
  // on light: a pink as bright as the page's but strong enough on the grey (#208), and a blue as strong
  const full = tone === "blue" ? (theme.dark ? C.info : "#0f6ca8") : theme.dark ? C.accent : "#ee2a7b";
  return faded(full, Math.max(0, Math.min(1, hot)), grey);
}

/** Text on a {@link heat} cell: white on strong colour, the theme's text colour on pale cells. */
export function heatText(t: number, theme: ChartTheme): string {
  return t > 0.55 || theme.dark ? "#ffffff" : theme.text;
}
