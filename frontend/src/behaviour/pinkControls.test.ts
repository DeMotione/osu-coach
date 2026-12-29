/**
 * Behaviour: the words on pink buttons are easy to read, and buttons, switches and sliders are of one colour (#209). A
 * failing test here means the app broke a rule: fix the code, not the test (see "Behaviour tests" in AGENTS.md).
 */
import { describe, expect, it } from "vitest";

const styles = import.meta.glob<string>("../**/*.css", { query: "?raw", import: "default", eager: true });
const css = (name: string) => Object.entries(styles).find(([path]) => path.endsWith(`/${name}`))?.[1] ?? "";

/** The [light, dark] values of a token. */
const token = (name: string) => {
  const m = css("tokens.css").match(new RegExp(`--${name}: light-dark\\((#\\w+), (#\\w+)\\)`));
  return m ? [m[1], m[2]] : ["", ""];
};
const luminance = (hex: string) => {
  const full = hex.length === 4 ? `#${[...hex.slice(1)].map((c) => c + c).join("")}` : hex;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(full.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};

describe("Pink buttons, switches and sliders (#209)", () => {
  it("have words that can be read: dark ones on the dark version's pink, white ones on a deeper shadow in the white version", () => {
    const words = token("on-action");
    for (const ground of [token("action"), token("action-hover")]) expect(contrast(ground[1], words[1])).toBeGreaterThanOrEqual(4.5);
    // the light pink and the white words are the maintainer's choice (#209): the shadow keeps the words readable on it
    expect(words[0]).toBe("#fff");
    expect(css("tokens.css")).toMatch(/--action-shadow: 0 1px 2px light-dark\(rgb\(150 20 80 \/ 0\.55\), transparent\)/);
    for (const sheet of ["Button.css", "Layout.css", "MapTable.css", "DateRangePicker.css"])
      expect(css(sheet), sheet).toMatch(/color: var\(--on-action\);\s*text-shadow: var\(--action-shadow\)/);
  });

  it("are the same pink everywhere, with a white ball on switches that are on and on sliders in the white version", () => {
    expect(css("Button.css")).toMatch(/\.btn--primary \{[^}]*background: var\(--action\);\s*color: var\(--on-action\)/);
    expect(css("fields.css")).toMatch(/:checked \+ \.switch__track \{[^}]*background: var\(--action\)/);
    expect(css("fields.css")).toMatch(/:checked \+ \.switch__track::after \{[^}]*background: var\(--on-action\)/);
    expect(token("knob")[0]).toBe("#fff");
    for (const sheet of ["Slider.css", "RangeSlider.css"]) {
      expect(css(sheet)).toMatch(/var\(--action\)/);
      expect(css(sheet).match(/background: var\(--knob\)/g)).toHaveLength(2); // Chrome's and Firefox's
    }
  });
});
