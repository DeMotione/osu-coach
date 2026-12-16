# Update prompts for Claude Code

You finished all the steps of the first build. These prompts change only what is new: the layout of "Suggestions found" and the pink route.

**Before you start**
1. Commit your finished work to git, so you can always go back.
2. Delete the old `design/map-pool-practice/` folder and put this one in its place.
3. Paste one prompt at a time. After each step, run the app, compare it with the screenshots, and commit.

---

## Step 1: Compare and plan (no code yet)

```
The design in design/map-pool-practice/ was updated. The Map Pool Practice page is already built and working. Only view 6, "Suggestions found", has a new layout.

Read design/map-pool-practice/SPEC.md, mainly "View 6: Suggestions found", and look at all screenshots that start with 06.
Then look at how the page is built now.

Don't write any code yet. Tell me:
1. What is different between the current page and the new view 6.
2. Which files you will change.
3. What you will not touch. The search, the saved pools, the file reading and the views 1 to 5 must keep working exactly as they do now.
4. How you will draw the curved route so it follows the layout when the size changes.
```

## Step 2: The new layout

```
Change "Suggestions found" to the new layout in design/map-pool-practice/SPEC.md, without the pink route for now.

- Move Learning Fundamentals and Similar Maps out of the right column, below the two columns.
- Learning Fundamentals is 100 % wide, with Step 1 and Step 2 side by side.
- Similar Maps is 70 % wide and centered.
- "Missing a map?" and Save Map Pool stay on the left, directly below "Maps in this pool".
- Use the column widths and the gaps from the spec, and build the part "Narrow windows".

Match screenshots/06-suggestions-found-1920-wide.png (ignore the pink lines) and 06-suggestions-found-1440-wide.png. Exact sizes are in views/06-suggestions-found.html.
Keep using the existing table component and the real search results. Don't change the search. Only do this step.
```

## Step 3: The pink route

```
Add the pink route from "The pink route" in design/map-pool-practice/SPEC.md.
Match 06-suggestions-found-1920-wide.png, 06b-route-split.png and 06c-route-join.png.

The lines must be smooth curves without corners. views/06-suggestions-found.html has a working example of the curves. Use it to understand the shape, then build it the way that fits this project.

Check that the lines still end in the right places when I resize the window, open and close the left menu, add a map, remove a map, and drop another map into the box.
They must not block clicks or dragging. Only do this step.
```

## Step 4: Final check

```
Compare "Suggestions found" with every screenshot that starts with 06 and every rule in "View 6" of design/map-pool-practice/SPEC.md. Check window widths 1440, 1920 and 2560.

Also check:
- The map image shows in the Map to Train box, and the music note shows for a map without an image (05b-map-without-image.png).
- Long map names and long "Why this map" texts don't break the tables.
- A pool with 5 maps and a pool with 25 maps: the route still looks right.
- A table without results.
- Light theme: the pink lines are easy to see.
- Views 1 to 5 look and work the same as before, and all existing tests still pass.

Make a list of everything that is different, broken or missing. Don't fix anything yet, show me the list first.
```

After you have read the list, tell it what to fix, for example: "Fix numbers 1, 2 and 4."
