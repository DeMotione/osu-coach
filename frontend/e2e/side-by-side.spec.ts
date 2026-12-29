/**
 * Behaviour: what stands side by side stands in line on every page, however long a heading or a text is, and the line
 * between my screen and the replay resizes those two only (#212). A failing test here means the app broke a rule: fix
 * the code, not the test (see "Behaviour tests" in AGENTS.md).
 */
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const RES = path.resolve("..", "backend", "tests", "resources");

async function job(request: APIRequestContext, url: string, data: object) {
  const { id } = await (await request.post(url, { data })).json();
  const read = async () => (await request.get(`/api/jobs/${id}`)).json();
  await expect.poll(async () => (await read()).status, { timeout: 170_000 }).toMatch(/succeeded|failed/);
  expect((await read()).status, `${url}: ${(await read()).error}`).toBe("succeeded");
}

let replay = "";

test.beforeAll(async ({ request }) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "osu-coach-side-"));
  for (const r of JSON.parse(fs.readFileSync(path.join(RES, "index.json"), "utf-8")) as { replay: string; md5: string }[]) {
    fs.copyFileSync(path.join(RES, "replays", r.replay), path.join(dir, r.replay));
    fs.copyFileSync(path.join(RES, "maps", `${r.md5}.osu`), path.join(dir, `${r.replay}.osu`));
  }
  // osu!stable: most sample plays are its own, and the spec files before this one leave another version chosen
  await request.patch("/api/settings", { data: { onboarded: true, download_maps: false, client: "stable" } });
  await job(request, "/api/library/scan", { folders: [dir] });
  await job(request, "/api/analysis", { player: "*" });
  const { replays } = await (await request.get("/api/check/replays")).json();
  replay = replays.find((r: { analysable: boolean }) => r.analysable).path;
});

/** What isn't in line on the page: of every two cards side by side, their headings, what starts under them, and their
 * charts; of fields side by side, their labels. */
const outOfLine = (page: Page) =>
  page.evaluate(() => {
    const found: string[] = [];
    const box = (e: Element) => e.getBoundingClientRect();
    const seen = (e: Element) => box(e).width > 1 && box(e).height > 1;
    const beside = (a: Element, b: Element) =>
      Math.abs(box(a).top - box(b).top) <= 2 && (box(a).right <= box(b).left + 1 || box(b).right <= box(a).left + 1);
    const pairs = (all: Element[]) => all.flatMap((a, i) => all.slice(i + 1).filter((b) => beside(a, b)).map((b) => [a, b] as const));
    const same = (what: string, a: Element | null | undefined, b: Element | null | undefined, edge: "top" | "bottom" = "top") => {
      if (!a || !b || !seen(a) || !seen(b)) return;
      const off = Math.round(box(a)[edge] - box(b)[edge]);
      if (Math.abs(off) > 1) found.push(`${what}: ${edge} ${off}px off`);
    };
    for (const parent of new Set([...document.querySelectorAll("main .card")].map((c) => c.parentElement!)))
      for (const [a, b] of pairs([...parent.children].filter((c) => c.matches(".card") && seen(c)))) {
        const name = [a, b].map((c) => c.querySelector(".card__title")?.textContent).join(" | ");
        const under = (c: Element) => c.querySelector(".card__head")?.nextElementSibling;
        same(`"${name}" headings`, a.querySelector(".card__title"), b.querySelector(".card__title"));
        same(`"${name}" under the headings`, under(a), under(b));
        same(`"${name}" charts`, a.querySelector(".chart-panel"), b.querySelector(".chart-panel"));
        // cards of one size have charts of one size (the tablet and the replay are resized by hand)
        if (Math.abs(box(a).width - box(b).width) <= 1) same(`"${name}" charts`, a.querySelector(".chart-panel"), b.querySelector(".chart-panel"), "bottom");
      }
    for (const list of document.querySelectorAll(".tips__list"))
      for (const [a, b] of pairs([...list.children]))
        for (const part of [".tip__title", ".tip__text", "summary", ".btn"]) same(`tips' ${part}`, a.querySelector(part), b.querySelector(part));
    for (const grid of document.querySelectorAll(".form-grid")) {
      const labels = [...grid.children].map((f) => f.querySelector(".field__label")).filter((l) => l !== null);
      for (const [i, a] of labels.entries())
        for (const b of labels.slice(i + 1))
          if (Math.abs(box(a).bottom - box(b).bottom) < 12) same(`"${a.textContent}" | "${b.textContent}" labels`, a, b, "bottom");
    }
    return found;
  });

test.describe("In line (#212)", () => {
  for (const width of [1156, 1280, 1440, 1920])
    test(`the two cards of clicks have their charts on the same lines (${width}px)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      await page.goto(`/check?path=${encodeURIComponent(replay)}`);
      const cards = page.locator(".clicks-card");
      await expect(cards.locator("canvas")).toHaveCount(2, { timeout: 60_000 });
      const [screen, jump] = await cards.evaluateAll((found) =>
        found.map((card) =>
          [".card__title", ".chart-panel", ".legend"].map((part) => {
            const { top, bottom } = card.querySelector(part)!.getBoundingClientRect();
            return part === ".card__title" ? Math.round(top) : [Math.round(top), Math.round(bottom)];
          }),
        ),
      );
      expect(jump).toEqual(screen);
      expect(await outOfLine(page)).toEqual([]);
    });

  // some cards differ by what you play with (Aim, Gear)
  for (const [width, device] of [1156, 1280, 1440, 1920].flatMap((w) => [[w, "tablet"], [w, "mouse"]] as const))
    test(`every page has its cards, tips and fields in line (${width}px, ${device})`, async ({ page, request }) => {
      expect((await request.put("/api/setup", { data: { device } })).ok()).toBe(true);
      await page.setViewportSize({ width, height: 1000 });
      const off: string[] = [];
      for (const url of ["/overview", "/progress", "/aim", "/tapping", "/sliders-reading", "/practice", "/practice?tab=fc", "/goals", "/gear", "/replays", "/settings"]) {
        await page.goto(url);
        await expect(page.locator("main .card").first()).toBeVisible({ timeout: 60_000 });
        await expect(page.locator(".skeleton, .spinner")).toHaveCount(0, { timeout: 60_000 });
        await page.waitForTimeout(400); // charts lay out after their card has its size
        off.push(...(await outOfLine(page)).map((o) => `${url}: ${o}`));
      }
      expect(off).toEqual([]);
    });

  test("Overview: the second column starts on the same line all the way down", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto("/overview");
    const edge = async (card: string) => Math.round((await page.locator(card).boundingBox())!.x);
    await expect(page.locator(".overview__misses")).toBeVisible({ timeout: 60_000 });
    expect(await edge(".since-last")).toBe(await edge(".overview__misses"));
  });
});

test("the line between my screen and the replay makes one larger and the other smaller, nothing else (#212)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`/check?path=${encodeURIComponent(replay)}`);
  await expect(page.locator(".replay__canvas")).toBeVisible({ timeout: 60_000 });
  await expect(page.locator(".clicks-card canvas")).toHaveCount(2, { timeout: 60_000 });
  const line = page.getByRole("separator", { name: "Size of the replay and what is beside it" });
  const width = async (part: string) => Math.round((await page.locator(part).first().boundingBox())!.width);
  const sizes = async () => ({ screen: await width(".tablet-area"), replay: await width(".replay__canvas"), clicks: await width(".clicks-card") });
  const drag = async (by: number) => {
    const box = (await line.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + 100];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + by / 2, y);
    await page.mouse.move(x + by, y);
    await page.mouse.up();
  };

  const before = await sizes();
  expect(before.screen).toBe(before.replay);
  await drag(-150);
  const larger = await sizes();
  expect(Math.abs(larger.replay - before.replay - 150)).toBeLessThanOrEqual(1);
  expect(Math.abs(before.screen - larger.screen - 150)).toBeLessThanOrEqual(1);
  expect(larger.clicks).toBe(before.clicks);
  expect(await outOfLine(page)).toEqual([]); // the drawing and the replay still start on one line

  await page.reload();
  await expect(page.locator(".replay__canvas")).toBeVisible({ timeout: 60_000 });
  await expect(page.locator(".clicks-card canvas")).toHaveCount(2, { timeout: 60_000 });
  expect(await sizes()).toEqual(larger);

  // as far as it goes: both are still there, and nothing sticks out
  for (const by of [-2000, 2000]) {
    await drag(by);
    const { screen, replay: played } = await sizes();
    expect(Math.min(screen, played)).toBeGreaterThanOrEqual(300);
    expect(await page.evaluate(() => [...document.querySelectorAll(".card")].filter((c) => c.scrollWidth > c.clientWidth + 1).length)).toBe(0);
  }
  await line.dblclick();
  expect(await sizes()).toEqual(before);

  // one under the other in a narrow window: no line
  await page.setViewportSize({ width: 390, height: 900 });
  await expect(line).toBeHidden();
});
