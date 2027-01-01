/**
 * Behaviour: text, numbers and fields that belong together stand in line (#210). A failing test here means the app broke
 * a rule: fix the code, not the test (see "Behaviour tests" in AGENTS.md).
 *
 * The answers of the API are changed on their way to the page only: the server the other tests use stays as it is.
 */
import { expect, test, type Page } from "@playwright/test";

async function answer(page: Page, url: string, change: object) {
  await page.route(url, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), ...change } });
  });
}

/** The edges of every element found, in whole pixels. */
const edges = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((found) =>
    found.map((e) => {
      const box = e.getBoundingClientRect();
      return { top: Math.round(box.top), bottom: Math.round(box.bottom), left: Math.round(box.left), right: Math.round(box.right) };
    }),
  );

const lines = (boxes: { top: number; bottom: number }[]) => boxes.map(({ top, bottom }) => [top, bottom]);

test.describe("In line (#210)", () => {
  for (const width of [1440, 1280]) {
    for (const [name, chosen] of [
      ["osu!lazer, Comfort Score", { client: "lazer", client_chosen: true, rating_engine: "comfort" }],
      ["osu!stable, Star Levels", { client: "stable", client_chosen: true, rating_engine: "irt" }],
      ["no version chosen", { client_chosen: false, rating_engine: "comfort" }],
    ] as const) {
      test(`Settings: both choices have their tiles and panels on the same lines (${name}, ${width}px)`, async ({ page }) => {
        await answer(page, "**/api/settings", { onboarded: true, ...chosen });
        await page.setViewportSize({ width, height: 1000 });
        await page.goto("/settings");
        await expect(page.getByRole("heading", { name: "How it works" })).toBeVisible();

        for (const part of [".segmented--tiles", ".settings-changes"]) {
          const [version, skills, ...more] = lines(await edges(page, part));
          expect(more).toEqual([]);
          expect(skills, part).toEqual(version);
        }
        if (chosen.client_chosen) {
          const rows = lines(await edges(page, ".settings-changes__row"));
          expect(rows).toHaveLength(8);
          expect(rows.slice(4)).toEqual(rows.slice(0, 4));
        }
        const switches = await edges(page, ".settings-pair .switch");
        expect(switches).toHaveLength(2);
        expect(switches[1].top).toBe(switches[0].top);
      });
    }
  }

  test("Settings: the osu! installs take the full width, no column cut off", async ({ page }) => {
    await answer(page, "**/api/settings", { onboarded: true, client: "stable", client_chosen: true });
    await page.route("**/api/installs", (route) =>
      route.fulfill({
        json: [
          { kind: "stable", root: "C:\\Users\\Player\\AppData\\Local\\osu!", replays: 1, beatmaps: 1 },
          { kind: "lazer", root: "C:\\Users\\Player\\AppData\\Roaming\\osu", replays: 1, beatmaps: 1 },
        ],
      }),
    );
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.goto("/settings");
    const table = page.getByRole("table", { name: "osu! installs" });
    await expect(table.getByText("No, you play osu!stable")).toBeVisible();
    expect(await page.locator(".table-wrap").evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
  });

  for (const width of [1440, 390]) {
    test(`Goals: the 4-week plan's skills and numbers stand under each other (${width}px)`, async ({ page }) => {
      await answer(page, "**/api/settings", { onboarded: true });
      await answer(page, "**/api/goals", {
        has_profile: true,
        weak_without_goal: [{ key: "consistency", label: "Consistency", value: 25, unit: "score", score: 25 }],
        suggested: [
          { skill: "consistency", label: "Consistency", current: 25, target: 35, unit: "score" },
          { skill: "reading", label: "Reading", current: 9, target: 19, unit: "score" },
          { skill: "accuracy", label: "Accuracy", current: 43, target: 100, unit: "score" },
        ],
      });
      await page.setViewportSize({ width, height: 1000 });
      await page.goto("/goals");
      await expect(page.locator(".goals__plan li")).toHaveCount(3);

      const column = async (nth: number) => edges(page, `.goals__plan li > :nth-child(${nth})`);
      const same = (values: number[]) => expect(new Set(values).size, values.join(", ")).toBe(1);
      same((await column(1)).map((b) => b.left));
      same((await column(2)).map((b) => b.right));
      same((await column(3)).map((b) => b.left));
      same((await column(4)).map((b) => b.right));
    });
  }
});
