/**
 * Behaviour: every chart and drawing stands on the same light or dark see-through ground, none on a black square (#216,
 * #208). A failing test here means the app broke a rule: fix the code, not the test (see "Behaviour tests" in AGENTS.md).
 */
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Schemas } from "../api/client";
import { clicksChart } from "../charts/aim";
import { chartTheme, hexTone } from "../charts/palette";
import { TabletHeat } from "../components/TabletHeat";
import { tabletView } from "../lib/tablet";

const theme = vi.hoisted(() => ({ dark: false }));
vi.mock("../lib/theme", () => ({ useTheme: () => theme }));

const styles = import.meta.glob<string>("../**/*.css", { query: "?raw", import: "default", eager: true });
const sources = import.meta.glob<string>(["../pages/*.tsx", "../components/*.tsx", "!../**/*.test.tsx"], { query: "?raw", import: "default", eager: true });
const css = (name: string) => Object.entries(styles).find(([path]) => path.endsWith(name))?.[1] ?? "";

const setup = {
  device: "tablet", screen_w_px: 1920, screen_h_px: 1080, area_w_mm: 58, area_h_mm: 45, area_x_mm: 76, area_y_mm: 47,
  tablet_w_mm: 152, tablet_h_mm: 95,
} as Schemas["SetupModel"];
const clicks = {
  view: "screen", enough: true, drawn: 2, x: [0.1, 1.4], y: [0.2, 0.3], hit: [true, false], summary: { mean_r: [0.1, 0.1] },
} as unknown as Schemas["Clicks"];

describe("The ground of charts and drawings (#216)", () => {
  it("is one and the same, and the drawings don't bring a dark one of their own", () => {
    expect(css("ChartPanel.css").match(/\.chart-panel[\w-]*\s*\{/g)).toHaveLength(1);
    expect(css("ChartPanel.css")).toMatch(/\.chart-panel \{[^}]*background: var\(--chart-ground\)/);
    expect(css("TabletHeat.css")).not.toMatch(/color-scheme/);
  });

  it("is under every chart: none stands on the bare background", () => {
    const charts = Object.entries(sources).filter(([, text]) => /<Chart\s/.test(text));
    expect(charts.length).toBeGreaterThan(5);
    const bare = charts.filter(([, text]) => !text.includes("<ChartPanel")).map(([path]) => path);
    expect(bare, "draws a chart without a ChartPanel").toEqual([]);
  });

  it.each([false, true])("has drawings and clicks in the colours of the version shown (dark: %s)", (dark) => {
    theme.dark = dark;
    const t = chartTheme(dark);
    const { container } = render(<TabletHeat view={tabletView(setup)} what="notes" />);
    expect(container.querySelector(`path[fill="${hexTone(0, t)}"]`)).not.toBeNull();
    // the circle the clicks are around: seen on its ground, not white on white
    expect(JSON.stringify(clicksChart(clicks, t))).toContain(`"color":"${t.text}"`);
  });
});
