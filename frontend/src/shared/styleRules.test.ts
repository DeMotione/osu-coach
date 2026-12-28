/**
 * The rules that keep one design everywhere (#165, AGENTS.md "Shared UI"): pages and feature components take their
 * buttons, fields, dialogs and states from src/shared, and stylesheets take colours, sizes, layers and timings from the
 * tokens. A failure names the file and what to use instead. An exception is added to an allow-list below with why.
 */
import { describe, expect, it } from "vitest";

const sources = import.meta.glob<string>(["../**/*.tsx", "!../**/*.test.tsx"], { query: "?raw", import: "default", eager: true });
const styles = import.meta.glob<string>("../**/*.css", { query: "?raw", import: "default", eager: true });
const entry = Object.entries(styles).find(([path]) => path === "../index.css")?.[1] ?? "";

const outsideShared = Object.entries(sources).filter(([path]) => !path.startsWith("./"));
const lineOf = (text: string, index: number) => text.slice(0, index).split("\n").length;

/** The classes of the shared building blocks: written by hand outside src/shared, they bypass the component. */
const SHARED_CLASSES = ["btn", "input", "select", "textarea", "toggle", "check", "dialog", "apply-status", "spinner", "skeleton"];
/** Inline styles that carry values worked out from data (a heat colour, a bar's width, a chart's height). */
const STYLE_ALLOWED = ["../app/Layout.tsx", "../charts/Chart.tsx", "../components/ReplayPlayer.tsx"];
/** Native controls with a look of their own: the theme switch, the table's page field, choice cards, star steps, a
 * share slider. */
const RAW_CONTROL_ALLOWED = ["../app/Layout.tsx", "../components/MapTable.tsx", "../components/onboarding/parts.tsx", "../components/StarPicker.tsx", "../pages/TappingPage.tsx"];
/** Radii that are geometry, not a design choice: the ends of the calendar's band around the days picked. */
const RADIUS_ALLOWED = ["17px 0 0 17px", "0 17px 17px 0"];
const ON_SCALE = new Set([2, 4, 6, 8, 10, 12, 14, 16, 24, 32, 48, 64]);

function problems(check: (path: string, text: string) => string[], files: [string, string][]): string[] {
  return files.flatMap(([path, text]) => check(path, text));
}

describe("one design everywhere (#165)", () => {
  it("pages and feature components use the shared buttons, fields, dialogs and states, not their classes", () => {
    const found = problems((path, text) => {
      const out: string[] = [];
      for (const m of text.matchAll(/className=\{?([^>\n]*)/g)) {
        for (const literal of m[1].matchAll(/["'`]([^"'`]*)["'`]/g)) {
          const bad = literal[1].split(/\s+/).find((c) => SHARED_CLASSES.includes(c) || SHARED_CLASSES.some((s) => c.startsWith(`${s}--`)));
          if (bad) out.push(`${path}:${lineOf(text, m.index)} uses .${bad}: use the shared component (src/shared)`);
        }
      }
      return out;
    }, outsideShared);
    expect(found).toEqual([]);
  });

  it("no inline styles but values worked out from data", () => {
    const found = problems(
      (path, text) => (STYLE_ALLOWED.includes(path) ? [] : [...text.matchAll(/style=\{\{/g)].map((m) => `${path}:${lineOf(text, m.index)}: a class, or a token, instead of style={{…}}`)),
      outsideShared,
    );
    expect(found).toEqual([]);
  });

  it("no hand-made dialogs, drop-downs or text areas, and native inputs only where they have a look of their own", () => {
    const found = problems((path, text) => {
      const out = [...text.matchAll(/<(dialog|select|textarea)\b/g)].map((m) => `${path}:${lineOf(text, m.index)}: <${m[1]}>: use Dialog / Select / TextArea`);
      if (!RAW_CONTROL_ALLOWED.includes(path))
        out.push(...[...text.matchAll(/<input\b/g)].map((m) => `${path}:${lineOf(text, m.index)}: <input>: use Input / Checkbox / Segmented`));
      return out;
    }, outsideShared);
    expect(found).toEqual([]);
  });

  it("src/shared doesn't import pages, features or the app", () => {
    const found = Object.entries(sources)
      .filter(([path]) => path.startsWith("./"))
      .flatMap(([path, text]) => [...text.matchAll(/from "((?:\.\.\/)+(?:pages|components|app)\/[^"]*)"/g)].map((m) => `${path} imports ${m[1]}`));
    expect(found).toEqual([]);
  });

  it("stylesheets take colours, type sizes, layers, timings and spacing from the tokens", () => {
    const found = Object.entries(styles)
      .filter(([path]) => !path.endsWith("/tokens.css") && path !== "../index.css")
      .flatMap(([path, css]) => {
        const out: string[] = [];
        const text = css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " ")); // comments out, lines kept
        const at = (i: number) => `${path}:${lineOf(text, i)}`;
        for (const m of text.matchAll(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(/g)) out.push(`${at(m.index)}: colour ${m[0]}: a colour token`);
        for (const m of text.matchAll(/font-size:\s*[\d.]+(?:px|rem)/g)) out.push(`${at(m.index)}: ${m[0]}: var(--t-…)`);
        for (const m of text.matchAll(/z-index:\s*-?\d+/g)) out.push(`${at(m.index)}: ${m[0]}: var(--z-…)`);
        for (const m of text.matchAll(/transition:[^;]*?\b(?!0m?s\b)\d*\.?\d+m?s\b[^;]*;/g)) out.push(`${at(m.index)}: transition timing: var(--dur…)`);
        for (const m of text.matchAll(/border-radius:\s*([^;]+);/g))
          if (/\d+px/.test(m[1]) && !/var\(--radius/.test(m[1]) && !RADIUS_ALLOWED.includes(m[1].trim())) out.push(`${at(m.index)}: border-radius: ${m[1]}: var(--radius…)`);
        for (const m of text.matchAll(/(?<![\w-])(?:gap|row-gap|column-gap|padding|margin)(?:-[a-z-]+)?:\s*([^;{}]+);/g))
          for (const px of m[1].matchAll(/(?<![\w.(-])-?(\d+)px\b/g))
            if (ON_SCALE.has(Number(px[1]))) out.push(`${at(m.index)}: ${px[0]} on the spacing scale: var(--s-…)`);
        return out;
      });
    expect(found).toEqual([]);
  });

  it("every stylesheet is in src/index.css, in its cascade order", () => {
    // paths from src/: the glob names them from here (./ui/…, ../pages/…), index.css from src (./pages/…)
    const fromSrc = (path: string) => (path.startsWith("./") ? `shared/${path.slice(2)}` : path.slice(3));
    const sheets = Object.keys(styles).map(fromSrc).filter((path) => path !== "index.css");
    const imported = [...entry.matchAll(/@import "\.\/([^"]+)"/g)].map((m) => m[1]);
    const missing = sheets.filter((path) => !imported.includes(path));
    const gone = imported.filter((path) => !sheets.includes(path));
    expect({ missing, gone }).toEqual({ missing: [], gone: [] });
  });
});
