# Prompts for Claude Code, step by step

Paste one prompt at a time. After each step, run the app, compare it with the screenshots, and commit to git before you go on. If something looks wrong, fix it before the next step.

These prompts expect this folder at `design/map-pool-practice/` in your project.

---

## Step 0: Understand and plan (no code yet)

```
Read design/map-pool-practice/SPEC.md and look at all images in design/map-pool-practice/screenshots/.
Then study this project: the framework, how pages and the left menu work, the Comfort table and its data source, the existing beatmap parser and star rating calculator, how data is stored, and how the light and dark themes work.

Don't write any code yet. Tell me:
1. Which existing components and functions you will reuse, with file paths.
2. What is missing and must be built new.
3. Your answers or questions for the section "Decide these with the owner".
4. A short plan that follows the steps in design/map-pool-practice/PROMPTS.md.
```

## Step 1: Upload view

```
Build view 1 from design/map-pool-practice/SPEC.md: the Upload view, including reading .osu and .osz files.
Match screenshots/01-upload.png and 01b-upload-no-saved-pools.png. Exact sizes and colours are in views/01-upload.html.
The Map Pools list can be empty for now. After a successful upload, show the maps as a simple list. The real table comes in the next step.
Add tests for reading files: one .osu, one .osz with several difficulties, a broken file, a wrong file type, a duplicate, and finding the background image (also when there is none).
Only do this step.
```

## Step 2: Configure the pool

```
Build the left column of view 3 and view 4 from design/map-pool-practice/SPEC.md: the table, the difficulty dropdown, the slot dropdown, the numbers with mods, "Missing a map?", Remove all, the Back button, and the automatic sorting when every map has a slot.
Match screenshots 03-configure-pool, 03b, 03c, 03f and 04-pool-ready.
Use the app's real star rating calculator for SR.
Add tests for the mod numbers (AR 9 with DT must give 10.3), swapping two slots, the extra free slot, and the sorting.
Leave out Save Map Pool and the right column. Only do this step.
```

## Step 3: Save, open and remove pools

```
Build saving from design/map-pool-practice/SPEC.md: the Save Map Pool button with the sliding name field (screenshot 03d), the Map Pools list on the Upload view, opening a saved pool, and the remove pop-up (screenshot 02).
Store pools the same way this app stores its other data, so they survive a restart.
Add tests for: save, rename, open, remove, and saving an opened pool again without making a copy.
Only do this step.
```

## Step 4: Map to Train and loading

```
Build the right column of view 3 and view 5 from design/map-pool-practice/SPEC.md: the Map to Train box, dragging a table row into it, clicking the six dots instead of dragging, and the loading state.
Show the map's background image in the box, or the placeholder when there is none.
Match screenshots 03-configure-pool, 03e-dragging-a-map, 05-finding-suggestions and 05b-map-without-image.
Put the search behind one function that returns the three lists. For now it waits 2 seconds and returns clearly marked test data.
Dropping another map must cancel the old search. Only do this step.
```

## Step 5: Suggestions found

```
Build view 6 from design/map-pool-practice/SPEC.md: the three boxes Map to Train, Learning Fundamentals and Similar Maps.
Reuse the existing Comfort table component for all three tables, with the same columns, arrows and Other maps button.
Match screenshots 06-suggestions-found-2560-wide and 06-suggestions-found-1920-wide, and check both window sizes.
Keep using the test data from step 4. Only do this step.
```

## Step 6: The real search

```
Replace the test data with a real search, following "What the search must find" in design/map-pool-practice/SPEC.md.
First explain how you will measure similar patterns with what this app already has (Skill demand, F(m), the Comfort map list) and wait for my OK before you write code.
Then build it, remove all test data, and add tests that check the rules in the table for each of the three lists.
Run it on one NM map with a low AR and one DT map, and show me the results.
```

## Step 7: Final check

```
Compare the finished page with every screenshot in design/map-pool-practice/screenshots/ and every rule in SPEC.md.
Make a list of everything that is different or missing. Don't fix anything yet, show me the list first.
Also check: light theme, keyboard only, a pool with 25 maps, very long map names, and an .osz with 10 or more difficulties.
```
