import { expect, test, type Page } from "@playwright/test";

/**
 * The loading bars (#227): a bar whose percent is known is filled from the left by just that much; one that doesn't
 * know how far the work is never looks like a share of it. With and without reduced motion (Windows' "Animation
 * effects" off).
 */

/** An analysis the player started, running at ``progress`` (null: not known yet). */
const analysis = (progress: number | null, automatic = false) => ({
  id: "job-227",
  kind: "analysis",
  status: "running",
  progress,
  message: "Building your profile…",
  created_at: new Date().toISOString(),
  automatic,
  replays: 37,
  estimate_seconds: 40,
});

async function running(page: Page, job: () => object) {
  await page.route(/\/api\/jobs(\/|\?|$)/, (route) =>
    route.fulfill({ json: /\/jobs\/[^/?]+/.test(route.request().url()) ? job() : [job()] }),
  );
  await page.goto("/replays");
}

/** Where a bar's filled part starts and ends, as shares of the bar. */
const filled = (page: Page, bar: string) =>
  page.locator(bar).evaluate((el) => {
    const outer = el.getBoundingClientRect();
    const inner = el.firstElementChild!.getBoundingClientRect();
    return [inner.left - outer.left, inner.right - outer.left].map((x) => Math.round((x / outer.width) * 100));
  });

test.beforeEach(async ({ request }) => {
  await request.patch("/api/settings", { data: { onboarded: true } });
});

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  for (const width of [1440, 390]) {
    test(`the analysis screen's bar fills with its percent (${reducedMotion}, ${width}px, #227)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.emulateMedia({ reducedMotion });
      let progress = 0.4;
      await running(page, () => analysis(progress));
      const cover = page.getByRole("dialog", { name: "Analysing your replays" });
      await expect(cover.getByText("40%")).toBeVisible();
      await expect.poll(() => filled(page, ".cover .progress__bar")).toEqual([0, 40]);
      progress = 1;
      await expect(cover.getByText("100%")).toBeVisible();
      await expect.poll(() => filled(page, ".cover .progress__bar")).toEqual([0, 100]);
    });
  }
}

for (const [where, bar, automatic] of [
  ["the analysis screen", ".cover .progress__bar", false],
  ["the status bar", ".statusbar__bar", true],
] as const) {
  test(`without motion, a bar that doesn't know its percent fades as a whole (${where}, #227)`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await running(page, () => analysis(null, automatic));
    await expect(page.locator(bar)).toBeVisible();
    expect(await filled(page, bar)).toEqual([0, 100]);
    const fades = await page.locator(`${bar} > span`).evaluate((el) =>
      el.getAnimations().map((a) => [(a as CSSAnimation).animationName, a.playState]),
    );
    expect(fades).toEqual([["bar-breathe", "running"]]);
  });
}
