import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const RES = path.resolve("..", "backend", "tests", "resources");
const INDEX = JSON.parse(fs.readFileSync(path.join(RES, "index.json"), "utf-8")) as { replay: string; md5: string }[];

/** The sample replays of the core tests, with their beatmaps, copied into a folder to scan. */
function playsFolder(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "osu-coach-plays-"));
  for (const r of INDEX) {
    fs.copyFileSync(path.join(RES, "replays", r.replay), path.join(dir, r.replay));
    fs.copyFileSync(path.join(RES, "maps", `${r.md5}.osu`), path.join(dir, `${r.replay}.osu`));
  }
  return dir;
}

/** An osu!stable folder with the sample replays in Data/r and their beatmaps in Songs, where detection won't look. */
function stableInstall(): string {
  const root = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "osu-coach-stable-")), "osu!");
  fs.mkdirSync(path.join(root, "Data", "r"), { recursive: true });
  for (const r of INDEX) {
    fs.copyFileSync(path.join(RES, "replays", r.replay), path.join(root, "Data", "r", r.replay));
    fs.mkdirSync(path.join(root, "Songs", r.md5), { recursive: true });
    fs.copyFileSync(path.join(RES, "maps", `${r.md5}.osu`), path.join(root, "Songs", r.md5, `${r.md5}.osu`));
  }
  return root;
}

/** Add a folder to read on the Replays page: Add folder opens the field its path is pasted in. */
async function addFolder(page: Page, folder: string) {
  await page.getByRole("button", { name: "Add folder" }).click();
  await page.getByRole("textbox", { name: /^Folder/ }).fill(folder);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText(folder, { exact: true })).toBeVisible();
}

/** The setup guide's dialog fits the window: nothing scrolls sideways, in the page or in the step. */
async function guideProblems(page: Page): Promise<string[]> {
  const problems: string[] = [];
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    problems.push(
      ...(await page.evaluate((w) => {
        const out: string[] = [];
        if (document.documentElement.scrollWidth > window.innerWidth + 1) out.push(`page scrolls sideways at ${w}px`);
        for (const el of Array.from(document.querySelectorAll<HTMLElement>(".onboarding__dialog, .onboarding__content, .onboarding__foot")))
          if (el.scrollWidth > el.clientWidth + 1) out.push(`${el.className} overflows at ${w}px (${el.scrollWidth} > ${el.clientWidth})`);
        return out;
      }, width)),
    );
  }
  return problems;
}

/**
 * The layout rules of the app: nothing scrolls sideways, cards never overflow, the two cards of a row are equally
 * tall, and every tile grid is completely filled (no half-empty last row).
 */
async function layoutProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const problems: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > window.innerWidth + 1) problems.push(`page scrolls sideways (${root.scrollWidth} > ${window.innerWidth})`);
    for (const card of Array.from(document.querySelectorAll<HTMLElement>(".card"))) {
      if (card.scrollWidth > card.clientWidth + 1)
        problems.push(`card "${card.querySelector(".card__title")?.textContent}" overflows (${card.scrollWidth} > ${card.clientWidth})`);
    }
    for (const row of Array.from(document.querySelectorAll<HTMLElement>(".row"))) {
      const kids = Array.from(row.children) as HTMLElement[];
      if (kids.length !== 2) {
        problems.push(`a row has ${kids.length} cards`);
        continue;
      }
      const [a, b] = kids.map((k) => k.getBoundingClientRect());
      const sideBySide = Math.abs(a.top - b.top) < 1;
      if (sideBySide && Math.abs(a.height - b.height) > 1) problems.push(`row cards differ in height (${a.height} vs ${b.height})`);
    }
    for (const grid of Array.from(document.querySelectorAll<HTMLElement>(".tiles"))) {
      const cols = getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean).length;
      const n = grid.children.length;
      if (n % cols !== 0) problems.push(`${n} tiles in ${cols} columns leave a gap`);
    }
    return problems;
  });
}

const PAGES = [
  ["/overview", "Overview"],
  ["/progress", "Progress"],
  ["/aim", "Aim"],
  ["/tapping", "Tapping"],
  ["/sliders-reading", "Sliders & Reading"],
  ["/practice", "Practice"],
  ["/goals", "Goals"],
  ["/gear", "Gear"],
  ["/replays", "Your replays"],
  ["/settings", "Settings"],
] as const;

test.describe.configure({ mode: "serial" });

test("the setup guide opens on the first start and can be skipped", async ({ page, request }) => {
  await page.goto("/replays");
  const guide = page.getByRole("dialog", { name: "Set up osu! coach" });
  await expect(guide.getByRole("heading", { name: "Which osu! do you play?" })).toBeVisible();
  expect(await guideProblems(page)).toEqual([]);
  await guide.getByRole("button", { name: "Skip setup" }).click();
  await expect(guide).toHaveCount(0);
  expect((await (await request.get("/api/settings")).json()).onboarded).toBe(true);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Your replays" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test.describe("after the setup", () => {
  test.beforeEach(async ({ request }) => {
    await request.patch("/api/settings", { data: { onboarded: true } });
  });

  test("pages explain what to do before anything is analysed", async ({ page }) => {
    await page.goto("/overview");
    await expect(page.getByRole("main").getByText("No replays analysed yet", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Go to Replays" }).click();
    await expect(page).toHaveURL(/\/replays$/);
    await expect(page.getByText("Scan for replays first")).toBeVisible();
  });

  test("scan, analyse and read every page", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

    await page.goto("/replays");
    await addFolder(page, playsFolder());
    await page.getByRole("button", { name: "Scan" }).click();
    await expect(page.getByText(/^Found 10 osu!standard replays/)).toBeVisible({ timeout: 120_000 });
    // the scan finds every replay; how many of them to analyse is chosen in the Analyse card (#36)
    const card = (title: string) => page.locator(".card", { has: page.getByRole("heading", { name: title }) });
    await expect(card("1 · Find replays").getByRole("radiogroup", { name: "Replays to read" })).toHaveCount(0);
    await expect(card("2 · Analyse").getByRole("radiogroup", { name: "Replays to read" })).toBeVisible();
    await page.getByRole("combobox", { name: "Player" }).selectOption("*");
    await expect(page.getByText(/10 replays of all players will be analysed/)).toBeVisible();
    await page.getByRole("button", { name: "Analyse replays" }).click();
    await expect(page.getByText(/^Analysed 10 replays/)).toBeVisible({ timeout: 300_000 });
    await expect(page.getByRole("heading", { name: "Analysed replays (10)" })).toBeVisible();
    await expect(page.locator(".status-line")).toContainText("10 replays");

    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      for (const [url, title] of PAGES) {
        await page.goto(url);
        await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
        await expect(page.locator(".skeleton")).toHaveCount(0, { timeout: 60_000 });
        await page.waitForTimeout(400);       // charts lay out after their card has its size
        const chartHeights = () => page.locator(".chart").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
        const before = await chartHeights();
        await page.waitForTimeout(1000);
        expect(await chartHeights(), `charts grew on ${url} at ${width}px`).toEqual(before);
        expect(await layoutProblems(page), `${url} at ${width}px`).toEqual([]);
      }
    }
    expect(errors).toEqual([]);
  });

  test("open a replay from the list in Detailed Map Analysis", async ({ page }) => {
    await page.goto("/replays");
    await page.getByRole("row", { name: /Miraie/ }).click();
    await page.getByRole("button", { name: "Detailed map analysis" }).click();
    await expect(page).toHaveURL(/\/check\?path=/);
    const timing = page.locator(".card", { has: page.getByRole("heading", { name: "Timing through the map" }) });
    await expect(timing).toBeVisible({ timeout: 120_000 });
    await expect(timing.locator(".stat", { hasText: "Misses / breaks" })).toContainText("30");
    // the misses are on the timeline and the chart, not in a list of their own (#211)
    await expect(page.getByRole("heading", { name: "Misses and combo breaks" })).toHaveCount(0);
    await expect(page.getByLabel("Only plays of this map")).toBeChecked();
    expect(await layoutProblems(page)).toEqual([]);
  });

  test("a replay that can't be opened in Detailed Map Analysis leads back to the list (#17)", async ({ page }) => {
    await page.goto(`/check?path=${encodeURIComponent(path.join(playsFolder(), "gone.osr"))}`);
    await expect(page.getByText("The replay file is no longer on this computer.")).toBeVisible();
    await page.getByRole("button", { name: "Back to your replays" }).click();
    await expect(page).toHaveURL(/\/check$/);
    await expect(page.getByRole("table", { name: "Your replays" }).locator("tbody tr")).not.toHaveCount(0);
    expect(await layoutProblems(page)).toEqual([]);
  });

  test("settings are remembered: best replays and the level set by hand", async ({ page, request }) => {
    await page.goto("/replays");
    await page.getByText("Best replays", { exact: true }).click();
    await expect.poll(async () => (await (await request.get("/api/settings")).json()).replay_set).toBe("best");
    await page.goto("/overview");
    const level = async () => (await (await request.get("/api/settings")).json()).level_override;
    const manual = page.locator("label.switch", { hasText: "Set my level by hand" });
    const status = page.locator(".apply-status");
    await manual.click();
    await expect(page.getByLabel("Set my level by hand")).toBeChecked();
    // nothing changes until Apply (#30)
    await expect(status).toHaveText("Not applied yet: press Apply.");
    expect(await level()).toBeNull();
    await page.getByLabel("My level (★)").fill("15");
    await expect(status).toHaveText("Enter a level from 1 to 12★.");
    await expect(page.getByRole("button", { name: "Apply" })).toBeDisabled();
    await page.getByLabel("My level (★)").fill("5.5");
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(status).toHaveText("Applied: every number on this page now uses 5.5★.");
    expect(await level()).toBe(5.5);
    await expect(page.getByText(/^Set by you\./)).toBeVisible();
    await expect(page.getByText("Your level: 5.50★")).toBeVisible();
    await expect(page.getByRole("button", { name: "Apply" })).toBeDisabled();
    await manual.click();
    await expect(status).toHaveText(/^Back to the detected level/);
    expect(await level()).toBeNull();
    await page.goto("/replays");
    await page.getByText("All replays", { exact: true }).click();
    await expect.poll(async () => (await (await request.get("/api/settings")).json()).replay_set).toBe("all");
  });

  test("the rating engine is switched on Settings and the Overview follows", async ({ page, request }) => {
    await page.goto("/settings");
    const engine = async () => (await (await request.get("/api/settings")).json()).rating_engine;
    expect(await engine()).toBe("comfort");
    await page.getByText("Star Levels (experimental)", { exact: true }).click();
    await expect(page.getByText("Applied: every page now uses this engine.")).toBeVisible({ timeout: 120_000 });
    expect(await engine()).toBe("irt");
    await page.goto("/overview");
    await expect(page.locator(".engine-badge")).toHaveText("Star Levels (experimental)");
    await expect(page.locator(".skeleton")).toHaveCount(0, { timeout: 60_000 });
    expect(await layoutProblems(page)).toEqual([]);
    await page.locator(".engine-badge").click();
    await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
    await page.getByText("Comfort Score", { exact: true }).click();
    await expect.poll(engine).toBe("comfort");
  });

  test("missing beatmaps and the osu! installs to read are chosen on Settings", async ({ page, request }) => {
    await page.goto("/settings");
    const download = async () => (await (await request.get("/api/settings")).json()).download_maps;
    await expect(page.getByRole("heading", { name: "osu! installs" })).toBeVisible();
    await expect(page.getByRole("checkbox", { name: /^Download beatmaps that aren't on this computer/ })).toBeChecked();
    await page.getByText("Download beatmaps that aren't on this computer").click();
    await expect.poll(download).toBe(false);
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await layoutProblems(page)).toEqual([]);
    }
    await page.getByText("Download beatmaps that aren't on this computer").click();
    await expect.poll(download).toBe(true);
  });

  test("the sidebar navigates, folds with Ctrl+B and remembers it", async ({ page }) => {
    await page.goto("/replays");
    const nav = page.getByRole("navigation", { name: "Pages" });
    await nav.getByRole("link", { name: "Aim" }).click();
    await expect(page).toHaveURL(/\/aim$/);
    await expect(page.getByTestId("toolbar-title")).toHaveText("Aim"); // the pages have no visible heading
    await expect(nav.getByRole("link", { name: "Aim" })).toHaveClass(/active/);
    await expect(page.getByRole("button", { name: "Back" })).toHaveCount(0);
    await nav.getByRole("link", { name: "Overview" }).click();
    await expect(page).toHaveURL(/\/overview$/);
    await nav.getByRole("link", { name: /^Replays/ }).click();
    await expect(page).toHaveURL(/\/replays$/);
    await page.keyboard.press("Control+b");
    await expect(page.locator(".app")).toHaveClass(/is-rail/);
    await page.reload();
    await expect(page.locator(".app")).toHaveClass(/is-rail/);
    await page.getByRole("button", { name: "Show sidebar" }).click();
    await expect(page.locator(".app")).not.toHaveClass(/is-rail/);
    await page.setViewportSize({ width: 390, height: 800 });
    await expect(nav).toBeHidden();
    await page.getByRole("button", { name: "Menu" }).click();
    await expect(nav.getByRole("link", { name: "Overview" })).toBeVisible();
  });

  test("the API reference and the installable app", async ({ page, request }) => {
    const docs = await request.get("/docs");
    expect(docs.ok()).toBe(true);
    expect(await docs.text()).toContain("/api/openapi.json");
    const manifest = await request.get("/manifest.webmanifest");
    expect(manifest.headers()["content-type"]).toBe("application/manifest+json");
    expect((await manifest.json()).icons).toHaveLength(3);
    await page.goto("/overview");
    await expect.poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())), { timeout: 30_000 }).toBe(true);
  });

  test("map tables are tables at the desktop app's opening size, tidy cards when narrower (#31)", async ({ page }) => {
    for (const path of ["/practice"]) {
      for (const [width, mode] of [[1280, "table"], [1100, "cards"], [390, "cards"]] as const) {
        await page.setViewportSize({ width, height: 820 });
        await page.goto(path);
        const table = page.locator(".map-table table").first();
        await expect(table).toBeVisible({ timeout: 60_000 });
        expect(await table.evaluate((t) => getComputedStyle(t).display), `${path} at ${width}px`).toBe(mode === "table" ? "table" : "block");
        if (mode === "cards") {
          // every line of a card is filled: its cells add up to the card's width
          const ragged = await page.locator(".map-table tbody tr").first().evaluate((tr) => {
            const lines = new Map<number, number>();
            for (const td of Array.from(tr.children)) {
              const r = td.getBoundingClientRect();
              lines.set(Math.round(r.top), (lines.get(Math.round(r.top)) ?? 0) + r.width);
            }
            return [...lines.values()].filter((w) => Math.abs(w - tr.clientWidth) > 2).length;
          });
          expect(ragged, `${path} at ${width}px`).toBe(0);
        }
        expect(await layoutProblems(page), `${path} at ${width}px`).toEqual([]);
      }
    }
  });

  test("Add goal opens a dialog with a button per skill; a skill with a goal has it changed, never a second one", async ({ page }) => {
    await page.goto("/goals");
    await page.getByRole("button", { name: "Add goal" }).click();
    const dialog = page.getByRole("dialog", { name: "Add a goal" });
    await expect(dialog).toBeVisible();
    expect(await layoutProblems(page)).toEqual([]);
    const skill = dialog.getByRole("group", { name: "Skill" }).getByRole("button").and(page.locator(":enabled")).first();
    const name = (await skill.locator("span").innerText()).trim();
    await skill.click();
    await dialog.getByRole("button", { name: "2 weeks" }).click();
    await dialog.getByRole("button", { name: "Add goal" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator(".goal__title").filter({ hasText: name })).toBeVisible();
    // the dialog again: that skill can be chosen, and its goal is changed instead of getting a second one
    await page.getByRole("button", { name: "Add goal" }).click();
    const taken = dialog.getByRole("button", { name: new RegExp(`^${name}`) });
    await expect(taken).toContainText("goal set");
    await taken.click();
    await dialog.getByRole("button", { name: "8 weeks" }).click();
    await expect(dialog.getByRole("button", { name: "Add goal" })).toHaveCount(0);
    await dialog.getByRole("button", { name: "Change goal" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator(".goal__title").filter({ hasText: name })).toHaveCount(1);
    await page.getByRole("button", { name: "Add goal" }).click();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("playlist stages show five maps each; Other maps shows the next five, Back returns to the ones before", async ({ page }) => {
    for (const path of ["/practice"]) {
      await page.goto(path);
      const tables = page.locator(".map-table");
      await expect(tables.first()).toBeVisible({ timeout: 60_000 });
      await expect(page.locator(".map-pagination")).toHaveCount(0);
      for (const table of await tables.all()) expect(await table.locator("tbody tr").count()).toBeLessThanOrEqual(5);
      const stage = page.locator(".card").filter({ has: page.getByRole("button", { name: "Other maps" }) }).first();
      if (await stage.count()) {
        const firstMap = () => stage.locator(".map-table tbody tr").first().locator("td").first().innerText();
        const back = stage.getByRole("button", { name: "Back" });
        const before = await firstMap();
        await expect(stage.getByText(/showing 1–5 of \d+/)).toBeVisible();
        // Back stays in place (no buttons shifting under the pointer), off at the first group; there is no Forward:
        // after Back, Other maps goes to the group already seen (#150)
        await expect(back).toBeDisabled();
        await expect(stage.getByRole("button", { name: "Forward" })).toHaveCount(0);
        await stage.getByRole("button", { name: "Other maps" }).click();
        await expect(stage.getByText(/showing 6–\d+ of \d+/)).toBeVisible();
        const second = await firstMap();
        expect(second).not.toBe(before);
        await back.click();
        await expect(stage.getByText(/showing 1–5 of \d+/)).toBeVisible();
        expect(await firstMap(), path).toBe(before);
        await expect(back).toBeDisabled();
        await stage.getByRole("button", { name: "Other maps" }).click();
        await expect(stage.getByText(/showing 6–\d+ of \d+/)).toBeVisible();
        expect(await firstMap(), path).toBe(second);
      }
      expect(await layoutProblems(page), path).toEqual([]);
    }
  });

  test("Get the playlist into osu!: lazer is one step, and no stray line tops a column beside another (#168)", async ({ page }) => {
    for (const path of ["/practice"]) {
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto(path);
      const panel = page.locator(".card").filter({ has: page.getByRole("heading", { name: /^Get .* into osu!/ }) });
      await expect(panel).toBeVisible({ timeout: 60_000 });
      await panel.getByRole("tab", { name: "osu!lazer" }).click();
      // "Send the maps to lazer" does it all: no manual steps beside it
      await expect(panel.getByRole("button", { name: /Send the maps to lazer/ })).toBeVisible();
      await expect(panel.getByText("Then, in lazer")).toHaveCount(0);
      // side by side (osu!stable's two columns), a section has no dividing line on top: it isn't below the other
      await panel.getByRole("tab", { name: "osu!stable" }).click();
      const borders = await panel.locator(".section").evaluateAll((els) => els.map((e) => getComputedStyle(e).borderTopWidth));
      expect(borders.length, path).toBeGreaterThan(1);
      expect(borders.every((b) => b === "0px"), `${path}: ${borders.join(", ")}`).toBe(true);
    }
  });

  test("F(m)'s calculation opens on top of everything, also below the last map of a stage (#167)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/practice");
    const stage = page.locator(".card").filter({ has: page.locator(".map-breakdown") }).first();
    await expect(stage).toBeVisible({ timeout: 60_000 });
    const last = stage.locator(".map-breakdown").last();
    await last.scrollIntoViewIfNeeded();
    await last.locator("summary").click();
    const list = last.locator("dl");
    await expect(list).toBeVisible();
    // where the next card is too: the calculation, not the card, is what's under the pointer at its bottom edge
    const onTop = await list.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.bottom - 4);
      return !!hit && el.contains(hit);
    });
    expect(onTop).toBe(true);
    await last.locator("summary").click();
    await expect(list).toBeHidden();
  });

  test("Where your clicks land: how to read it is in its hint; plays by star rating and by days with plays", async ({ page }) => {
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 820 });
      await page.goto("/aim");
      const card = page.locator(".clicks-card");
      await expect(card.locator("canvas")).toBeVisible({ timeout: 60_000 });
      await expect(card.locator(".card__title .hint")).toHaveAttribute("aria-label", /Each dot is one click/);
      await expect(card.getByText("Each dot is one click")).toBeHidden();
      await expect(card.getByText(/\d+ of \d+ plays/)).toBeVisible();
      // side by side, the two filters line up: label lines, controls and bottoms
      const lines = await card.locator(".labelled").evaluateAll((els) =>
        els.map((e) => [e.firstElementChild!, e.lastElementChild!].map((c) => Math.round(c.getBoundingClientRect().top)).concat(Math.round(e.getBoundingClientRect().bottom)).join()),
      );
      if (width === 1280) expect(new Set(lines).size, `filters at ${width}px`).toBe(1);
      expect(await layoutProblems(page), `aim at ${width}px`).toEqual([]);
    }
    const card = page.locator(".clicks-card");
    const count = card.getByText(/\d+ of \d+ plays/);
    const all = await count.innerText();
    // the low handle to the top end: only the hardest plays count
    const low = card.getByRole("slider", { name: "Lowest" });
    if (await low.count()) {
      await low.focus();
      await page.keyboard.press("End");
      await expect(count).not.toHaveText(all);
      await page.keyboard.press("Home");
      await expect(count).toHaveText(all);
    }
    // the calendar starts from the last day with plays; days without plays can't be picked
    await card.getByRole("button", { name: /Played: all dates/ }).click();
    const calendar = page.getByRole("dialog", { name: "Pick the first and the last day" });
    await expect(calendar).toBeVisible();
    expect(await layoutProblems(page)).toEqual([]);
    await expect(calendar.locator(".calendar__day[aria-pressed=true]")).toHaveCount(1);
    await expect(calendar.locator(".calendar__day:not(.has-plays)").first()).toBeDisabled();
    await expect(calendar.getByRole("button", { name: "Next month" })).toBeDisabled();
    await calendar.getByRole("button", { name: "Apply" }).click();
    await expect(calendar).toBeHidden();
    await expect(count).not.toHaveText(all);
    await card.getByRole("button", { name: "All dates" }).click();
    await expect(count).toHaveText(all);
  });

  test("a big drop of replay files names only the first 15 (#37)", async ({ page }) => {
    await page.goto("/replays");
    const files = INDEX.flatMap((r) => [path.join(RES, "replays", r.replay), path.join(RES, "maps", `${r.md5}.osu`)]);
    await page.locator(".dropzone input[type=file]").setInputFiles(files);
    await expect(page.getByText(`and ${files.length - 15} more`)).toBeVisible();
    await expect(page.locator(".file-list .chip")).toHaveCount(16);
    expect(await layoutProblems(page)).toEqual([]);
  });

  test("replay files added by hand stay when more are added later (#38)", async ({ page, request }) => {
    const mine = INDEX.filter((r) => r.replay.startsWith("mot1one__"));
    const files = (r: (typeof INDEX)[number]) => [path.join(RES, "replays", r.replay), path.join(RES, "maps", `${r.md5}.osu`)];
    const library = async () => (await (await request.get("/api/library")).json()) as { replays: number; files: unknown[] };
    await page.goto("/replays");
    const drop = page.locator(".dropzone input[type=file]");
    const mode = async () => (await (await request.get("/api/settings")).json()).source_mode;
    await drop.setInputFiles([...files(mine[0]), ...files(mine[1])]);
    await page.getByText("Use only the added files", { exact: true }).click();
    await expect.poll(mode).toBe("files");
    await page.getByRole("button", { name: "Scan", exact: true }).click();
    await expect.poll(async () => (await library()).replays, { timeout: 120_000 }).toBe(2);
    // later (the page opened again): the two are still there, and one more joins them
    await page.reload();
    await expect(page.getByText("Added files", { exact: true })).toBeVisible();
    await expect(page.getByText("4 files", { exact: true })).toBeVisible();
    await drop.setInputFiles(files(mine[2]));
    await expect(page.getByText("6 files, 2 new", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Scan", exact: true }).click();
    await expect.poll(async () => (await library()).replays, { timeout: 120_000 }).toBe(3);
    expect(await layoutProblems(page)).toEqual([]);
    await page.getByRole("button", { name: "Remove the added files" }).click();
    await expect(page.getByText("Added files", { exact: true })).toHaveCount(0);
    expect((await library()).files).toEqual([]);
    await expect.poll(mode).toBe("library"); // no files left to read only: back to the osu! installs and folders
  });

  test("players of deleted replays leave the Analyse card at the next scan (#35)", async ({ page }) => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "osu-coach-deleted-"));
    for (const r of INDEX.filter((x) => x.replay.startsWith("mot1one__")).slice(0, 2))
      fs.copyFileSync(path.join(RES, "replays", r.replay), path.join(folder, r.replay));
    const removeFolders = async () => {
      const remove = page.getByRole("button", { name: "Remove this folder" });
      while (await remove.count()) await remove.first().click();
    };
    const scan = async (found: number) => {
      await page.getByRole("button", { name: "Scan", exact: true }).click();
      await expect(page.getByText(new RegExp(`^Found ${found} osu!standard replays`))).toBeVisible({ timeout: 120_000 });
    };
    await page.goto("/replays");
    await expect(page.getByRole("button", { name: "Add folder" })).toBeVisible();
    await removeFolders();
    await addFolder(page, folder);
    await scan(2);
    await expect(page.getByRole("combobox", { name: "Player" })).toContainText("Mot1one");
    // the replays are deleted, then scanned again: nobody is left to analyse
    for (const f of fs.readdirSync(folder)) fs.rmSync(path.join(folder, f));
    await scan(0);
    await expect(page.getByText(/^No osu!standard replays found there/)).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Player" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Analyse replays" })).toBeDisabled();
    await removeFolders();
    await addFolder(page, playsFolder()); // back to the sample plays for the tests after this one
    await scan(10);
  });
});

test("the setup guide: osu! folder, playstyle, replays, tour", async ({ page, request }) => {
  await request.patch("/api/settings", { data: { onboarded: false } });
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto("/replays");
  const guide = page.getByRole("dialog", { name: "Set up osu! coach" });

  // 1 · osu! version, and its folder, which wasn't found automatically
  await expect(guide.getByRole("heading", { name: "Which osu! do you play?" })).toBeVisible();
  await guide.getByText("osu!stable", { exact: true }).click();
  await expect(guide.getByText(/osu!stable wasn't found automatically/)).toBeVisible();
  const folder = guide.getByLabel("osu!stable folder");
  await folder.fill(path.join(os.tmpdir(), "no-osu-here"));
  await guide.getByRole("button", { name: "Check folder" }).click();
  await expect(guide.getByText(/^No osu! found in/)).toBeVisible();
  const osu = stableInstall();
  await folder.fill(osu);
  await guide.getByRole("button", { name: "Check folder" }).click();
  await expect(guide.getByText(/^Found osu!stable/).first()).toBeVisible();
  expect(await guideProblems(page)).toEqual([]);
  await guide.getByRole("button", { name: "Continue", exact: true }).click();

  // 2 · playstyle and its settings
  await expect(guide.getByRole("heading", { name: "How do you play?" })).toBeVisible();
  await guide.getByText("Mouse", { exact: true }).click();
  await guide.getByText("Rapid trigger keyboard", { exact: true }).click();
  await expect(guide.getByRole("radio", { name: "Rapid trigger keyboard" })).toBeChecked();
  await guide.getByRole("spinbutton", { name: "Mouse DPI" }).fill("1600");
  await guide.getByRole("spinbutton", { name: "osu! sensitivity" }).fill("0.8");
  await guide.getByRole("spinbutton", { name: "Actuation point (mm)" }).fill("0.4");
  expect(await guideProblems(page)).toEqual([]);
  await guide.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(guide.getByRole("heading", { name: "Find your replays" })).toBeVisible();
  expect(await (await request.get("/api/setup")).json()).toMatchObject({
    client: "stable",
    device: "mouse",
    keyboard: "rapid_trigger",
    mouse_dpi: 1600,
    ingame_sens: 0.8,
    actuation_mm: 0.4,
  });

  // 3 · the folder from step 1 is read, then analysed by itself
  await expect(guide.getByLabel(`osu!stable – ${osu}`)).toBeChecked();
  expect(await guideProblems(page)).toEqual([]);
  await guide.getByRole("button", { name: "Find and analyse my replays" }).click();
  await expect(guide.getByText(/^Analysed \d+ replays/)).toBeVisible({ timeout: 300_000 }); // of the player chosen last
  await guide.getByRole("button", { name: "Continue", exact: true }).click();

  // 4 · the tour
  await guide.getByRole("button", { name: "Show me around" }).click();
  for (const group of ["Replays", "Analysis"]) {
    await expect(guide.getByRole("heading", { name: group, exact: true })).toBeVisible();
    expect(await guideProblems(page)).toEqual([]);
    await guide.getByRole("button", { name: "Next", exact: true }).click();
  }
  await expect(guide.getByText("Goals", { exact: true })).toBeVisible();
  await guide.getByRole("button", { name: "Finish the tour" }).click();

  // 5 · done: on to the Overview, and the guide stays closed
  await expect(guide.getByRole("heading", { name: "You're all set!" })).toBeVisible();
  await expect(guide.getByText("Mouse · 1,600 DPI, sensitivity 0.8")).toBeVisible();
  await guide.getByRole("button", { name: "Start using osu! coach" }).click();
  await expect(page).toHaveURL(/\/overview$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect((await (await request.get("/api/settings")).json()).onboarded).toBe(true);

  // what was entered is on Gear, always shown (#199); the guide opens again from the toolbar
  await page.goto("/gear");
  await expect(page.getByRole("spinbutton", { name: "Mouse DPI" })).toHaveValue("1600");
  await expect(page.getByRole("spinbutton", { name: "Actuation point (mm)" })).toHaveValue("0.4");
  await page.getByRole("button", { name: "Setup guide" }).click();
  await expect(page.getByRole("dialog", { name: "Setup guide" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
