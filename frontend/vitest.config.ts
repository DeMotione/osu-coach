import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    // stylesheets are read as text only (?raw): the design rules (shared/styleRules.test.ts) and the chart palette
    // (charts/palette.test.ts) check them; components import none, so no test renders with styles (#165)
    css: { include: [/\.css(\?|$)/] },
  },
});
