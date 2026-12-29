import { expect, it } from "vitest";

import { NAV, visiblePages } from "./nav";

it("shows Map Pool Practice in Improve only when tournament settings are enabled", () => {
  const improve = NAV.find((group) => group.group === "Improve");
  expect(improve?.items.map((item) => item.label)).toEqual([
    "Tips",
    "Setup Settings",
    "Map Pool Practice",
    "Skill Development",
    "Goals & Training",
    "Play Goals",
  ]);
  expect(visiblePages(false).some((item) => item.path === "/map-pool-practice")).toBe(false);
  expect(visiblePages(true).some((item) => item.path === "/map-pool-practice")).toBe(true);
});
