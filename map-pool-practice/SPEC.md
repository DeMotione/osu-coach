# Map Pool Practice: requirements

A new page in osu! coach. The player uploads a tournament map pool, sorts each map into its slot (NM 1, HR 2, DT 3 and so on), then picks one map and gets easier and similar maps to train on.

"Map Pool Practice" already exists in the left menu under IMPROVE. This is the page behind it.

## How to use this folder

| Folder | What it is | Use it for |
| --- | --- | --- |
| `screenshots/` | Every view as an image | How it must look |
| `views/` | The same views as plain HTML with inline styles | Exact sizes, colours, spacing and texts |
| `source/` | The clickable prototype the views came from | How an interaction behaves. Read it, don't copy it |

Rules for the build:

1. Use the app's own framework, components, colours, icons and table styles wherever they exist. The design copies the app's look from screenshots, so if a value differs slightly from the app's own, the app's value wins.
2. Don't rebuild the left menu, top bar or bottom status bar. They are in the design only for context.
3. All maps, images, numbers and pool names in the design are examples. Never ship them.
4. `03` to `06` are one page in different states, not separate pages.
5. Follow the app's existing way of doing translations, light and dark theme, storage and file access.

## The views

| # | View | Screenshot |
| --- | --- | --- |
| 1 | Upload, with the list of saved pools | `01-upload`, `01b-upload-no-saved-pools` |
| 2 | Pop-up: remove a saved pool | `02-remove-pool-popup` |
| 3 | Configure the pool | `03-configure-pool`, `03b` to `03f` |
| 4 | Pool ready (every map has a slot) | `04-pool-ready` |
| 5 | Finding suggestions (loading) | `05-finding-suggestions`, `05b-map-without-image` |
| 6 | Suggestions found | `06-suggestions-found-2560-wide`, `06-suggestions-found-1920-wide` |

---

## View 1: Upload

Two boxes side by side, 32 px apart, the same height.

**Map Pools (left, up to 420 px wide)**
- Lists the saved pools. Each row has only the pool name and an X button.
- The list sits in its own darker area inside the box and scrolls when it is long.
- A name that is too long is cut with "…". The full name shows on hover.
- Clicking a name opens that pool in view 3 (or 4 if every map has a slot).
- Clicking X opens the pop-up in view 2.
- With no saved pools it says "No saved map pools yet."

**Add your map pool (right, 16:9, up to 960 px wide)**
- A drop area and a "Choose files" button. Both accept many `.osu` and `.osz` files at once.
- The drop area turns pink while files are dragged over it.
- When at least one map was read, go to view 3.

There is no Back button on this view.

### Reading the files

- `.osu` is one difficulty of one map.
- `.osz` is a zip with one or more `.osu` files. It becomes one row in the table, with all its difficulties in the Difficulty dropdown.
- Read artist, title, difficulty name, BPM, AR and length. If the app already has a beatmap parser, use that.
- BPM is the one used for the longest part of the map.
- **Map image:** the `.osu` file names its background image in the `[Events]` section, like `0,0,"bg.jpg",0,0`. The image itself is inside the `.osz`. Each difficulty can have a different one. File names in the zip don't always match in upper and lower case, so ignore case.
- A single `.osu` file has no image inside, only the name. Look for the map in the player's osu! library if the app can do that. Otherwise show the placeholder (`05b-map-without-image`).
- If `ApproachRate` is missing (old maps), use `OverallDifficulty`.
- Skip a file that can't be read and keep going with the others. Show the message in `03f-wrong-file-message`: "1 file skipped" and "No map could be read from notes.txt. Only .osu and .osz files work here."
- Don't add the same map twice.

## View 2: Remove a saved pool

- A pop-up in the middle of the screen over a dark background.
- Title: "Remove this map pool?" Text: "**{pool name}** will be removed from your list. You can't undo this."
- Buttons: Cancel and Remove. The keyboard focus starts on Cancel.
- Escape closes it without removing anything. Tab stays inside the pop-up.

## View 3: Configure the pool

**Top:** a soft grey "Back" button with a left arrow. It goes to view 1.

**Left column:** title "1. Configure the Map Pool", text "Select the correct difficulty and the correct pick for each map."

### The table, "Maps in this pool"

| Column | Content |
| --- | --- |
| Map | Six drag dots, then "Artist – Title". No difficulty name here |
| SR | Star rating, like "7.07 ★" |
| BPM | |
| AR | One decimal |
| Length | m:ss |
| Difficulty | A dropdown if the file has several difficulties. Plain text if it has one |
| Slot | The slot dropdown |
| Remove | An X that takes the map out of the pool |

"Remove all" at the top right empties the pool and goes back to view 1.

**Difficulty dropdown** (`03b`): lists every difficulty in the file with its star rating. Picking one updates SR, BPM, AR and length in that row.

**Slot dropdown** (`03c`): one line per mod, in this order:

| Mod | Short | Slots shown at first |
| --- | --- | --- |
| No mod | NM | 5 |
| Hard rock | HR | 2 |
| Hidden | HD | 2 |
| Double time | DT | 3 |
| Free mod | FM | 2 |
| Tiebreaker | TB | 1, never more |

- Every tournament is different, so there is always one free slot more than the pool uses. When HR 1 and HR 2 are taken, HR 3 appears. The tiebreaker is the exception.
- A slot can hold only one map. Taken slots have a dashed border. Picking one swaps the two maps.
- "Clear slot" shows when the map already has a slot.
- Each mod has its own colour, see `views/`.

**Numbers include the slot's mod.** They change as soon as a slot is picked:

| Slot | BPM | Length | AR | SR |
| --- | --- | --- | --- | --- |
| NM, HD, FM, TB | same | same | same | same as no mod |
| HR | same | same | × 1.4, at most 10 | calculate with HR |
| DT | × 1.5 | ÷ 1.5 | see below | calculate with DT |

AR with DT: turn AR into milliseconds, divide by 1.5, turn it back.
- AR above 5: `ms = 1200 - 150 × (AR - 5)`. Otherwise: `ms = 1800 - 120 × AR`.
- Back: if `ms` is below 1200, `AR = 5 + (1200 - ms) / 150`. Otherwise `AR = (1800 - ms) / 120`.
- Check: AR 9 with DT is 10.3.

SR must come from the app's real star rating calculator. The prototype only fakes it.

### Below the table

- **"Missing a map?"** is a strip where more files can be dropped or chosen. They are added to the bottom of the table without a slot. The error message for skipped files shows just above it.
- **Save Map Pool** is a pink button on the right (`03d`):
  1. First click: a name field slides out to the left until it reaches the left edge of the table. The button label changes to "Save". The field gets the focus.
  2. Second click, or Enter: saves the pool under that name. The field slides back and "Saved as {name}" shows next to the button.
  3. With an empty name nothing is saved. The field gets a red border and says "Type a name first".
  4. Escape closes the field without saving.
- A pool can be saved before every map has a slot.
- Saving a pool that was opened from the list updates it, also when the name changed. It doesn't create a copy.
- "Saved as {name}" disappears when the pool changes after saving.

### What a saved pool must remember

The name, the maps, and for each map the chosen difficulty, slot and image. It must still be there after the app restarts.

**Right column:** title "2. Search for the Map Suggestions", text "Choose a map to train and get similar maps to practise on." Below it the "Map to Train" box with an empty drop area: "Drop a map here", "Hold a map in the table and drag it into this box."

- Any table row can be dragged into the box (`03e`). While dragging, the row fades and the box turns pink and says "Drop it here".
- Clicking the six dots does the same as dragging, for people who can't drag.
- The box stays visible while the table scrolls.
- Dropping a map goes to view 5.

## View 4: Pool ready

The same page. When the last map gets its slot, the table sorts itself: NM, HR, HD, DT, FM, TB, and by number inside each mod.

It only sorts once every map has a slot. Sorting after each pick would move rows while the player is working down the list.

## View 5: Finding suggestions

- The "Map to Train" box shows the chosen map: its image, slot, name, difficulty, SR, BPM, AR, length, and an X that empties the box.
- **Image:** 88 × 88 px with 14 px rounded corners, on the right side of the box, between the map name and the X. Crop it to the middle, don't stretch it. Use the image of the chosen difficulty. Without an image, show a dark gray square with a music note.
- The map's row in the table has a pink tint.
- Below it a spinning circle, "Finding the best maps to train on", and "Looking for maps that play like this one. To switch, drag another map into the box."
- Dropping another map starts a new search. A result from the old search must not show up afterwards.

## View 6: Suggestions found

Three separate boxes in the right column, 24 px apart:

1. **Map to Train:** the chosen map with its numbers on the right. The image from view 5 sits directly to the left of SR. The table column on the left gets a little narrower (880 px).
2. **Learning Fundamentals** (24 px title), with two tables:
   - **Step 1: easier patterns, same approach rate.** "Similar maps, but with a lower star rating and easier patterns."
   - **Step 2: easier patterns, lower BPM.** "Similar patterns, but with a lower BPM."
3. **Similar Maps:** "Maps that are very similar to the map you chose."

**Layout:** Step 1 and Step 2 sit side by side when each can be at least 600 px wide, for example in a 2560 px window. In a 1920 px window Step 2 goes below Step 1.

**All three tables use the same columns as the app's existing "Comfort" table.** Reuse that component:
Map (with the difficulty in square brackets), Mods, Difficulty, BPM, AR, Length, Why this map, Skill demand, F(m), Link.
Each table also has "showing 1–5 of N", the two arrows and "Other maps", with the same behaviour as in Comfort.

### What the search must find

| Table | Star rating | BPM | AR | Patterns |
| --- | --- | --- | --- | --- |
| Step 1 | clearly lower, easiest first | similar | same | easier |
| Step 2 | lower | clearly lower | same | similar |
| Similar Maps | similar | similar | similar | similar |

- Compare with the numbers **after** the slot's mod, and suggest maps with that same mod in the Mods column. For a DT slot the player must train DT.
- AR must stay the same in Step 2. Lowering it too would make the map harder to read, not easier.
- "Why this map" is one short, concrete reason, like "same patterns, 48 BPM slower". It must be true for that map.
- If a table has no results, say so in that table. Don't fill it with maps that don't fit.

Example: the pool has an AR 6 map on NM 5, but the player normally plays AR 9 to 10. Step 1 gives simple AR 6 maps, so the player can learn to read AR 6 before playing the real map.

---

## Decide these with the owner before building them

1. **Back with unsaved changes.** The design simply goes back. Suggested: keep the pool, or ask "Save before leaving?".
2. **Step 2 on slow maps.** Lower BPM helps most on DT maps. Suggested: hide Step 2 when the map is already slow.
3. **How to measure "similar patterns".** Check what the app's Skill demand and F(m) already measure (jumps, streams, spacing) before inventing something new.
4. **Where the suggested maps come from.** Comfort already lists 1978 maps. Find out if the same source can be used.

## Small thing to fix in the build

Views 3 to 5 say "Map to train" and view 6 says "Map to Train". Use "Map to Train" everywhere.
