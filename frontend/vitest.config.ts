import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    // styles stay out of the tests, but the design tokens, which charts/palette.test.ts holds the charts to (#165)
    css: { include: [/tokens\.css/] },
  },
});
