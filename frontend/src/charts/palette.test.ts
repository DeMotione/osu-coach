import { describe, expect, it } from "vitest";

import tokens from "../shared/styles/tokens.css?raw";
import { C } from "./palette";

const kebab = (key: string) => key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

describe("chart colours", () => {
  it("are the --chart-* tokens of tokens.css: one palette for the canvas and the CSS (#165)", () => {
    for (const [key, value] of Object.entries(C)) {
      const token = tokens.match(new RegExp(`--chart-${kebab(key)}:\\s*(#[0-9a-fA-F]{6})`));
      expect(token?.[1].toLowerCase(), `--chart-${kebab(key)}`).toBe(value.toLowerCase());
    }
  });
});
