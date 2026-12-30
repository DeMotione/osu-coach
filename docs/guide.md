# osu! coach player guide

[Back to osu! coach](../README.md) · [Download](https://github.com/DeMotione/osu-coach/releases/latest) · [Technical reference](technical.md)

This guide follows the **v0.10.3** desktop app. The [source build](technical.md#run-from-source) has a few extra controls, listed [at the end](#changes-on-main).

[Install](#install) · [Find replays](#find-your-replays) · [Read scores](#understand-your-scores) · [Pick maps](#make-a-playlist) · [Play in osu!](#play-the-maps) · [Track progress](#track-progress)

## Install

Open the [latest release](https://github.com/DeMotione/osu-coach/releases/latest) and expand **Assets**. Choose the file for your computer. The number in the filename changes with each release. The desktop app includes what it needs to run.

| Your computer | File ending | What to do |
| --- | --- | --- |
| Windows 10 or 11 | `-setup.exe` | Run this installer for your account. No administrator rights needed. |
| Windows with several users | `-x64.msi` | Install for everyone with administrator rights. |
| Windows without installation | `-windows-portable.exe` | Run the file directly. |
| Ubuntu 22.04+, Debian 12+ or Mint 21+ | `_amd64.deb` | Open with your package installer. |
| Arch, Manjaro or EndeavourOS | `.pkg.tar.zst` | Use your package manager. |

On Windows, run a newer setup over the old one to keep settings, progress and the replay cache. The v0.10.3 installers are unsigned, so Windows may show a warning. Check the source and [verify your download](technical.md#check-a-download) before running it.

[Linux installation and removal commands](technical.md#package-commands)

## Find your replays

On the first launch, choose **stable** or **lazer**, check the detected folder, enter your playstyle and let the guide find and analyse your replays. The final screens introduce the app. Use the compass button to reopen setup if you skipped it.

If no replays appear, open **Replays** and try the following steps.

1. Add your folder under **Extra folders** or drop exported `.osr` files onto the page. Include the matching `.osu` beatmaps if you have them.
2. Select **Scan**. If several players appear, choose your own name under **Player**.
3. Start with **Latest 100** and select **Analyse replays**. You can also choose 500 or 1,000. Scanned folders cover the last year. For an older replay, choose **Only these files** and drop its `.osr` file there.

For **osu!stable**, look in `Data/r` and `Replays` under your installation, often `%LOCALAPPDATA%\osu!` or `C:\osu!`. The app also checks common Wine locations. For **osu!lazer**, select the data folder, usually `%APPDATA%\osu` or `~/.local/share/osu`. The app can read lazer’s file store and check `storage.ini` for a moved location.

While the app is open, **Analyse new plays automatically** watches scanned installations for newly saved replays. A play must produce a replay file for it to appear. You can switch this off on **Replays**. It gives way to osu!: the analysis runs at a low priority, and the skill scores of your older months are rated again once you close osu!, or when you open a page that shows them. The app remembers your last analysis and reuses cached results.

## Understand your scores

Start on **Overview**. **Current skill level** compares your skills. **Strengths & weaknesses** suggests what to try next. Open the **?** next to a heading for help with a number.

**Comfort Score** runs from 0 to 100. A score of 50 represents the estimated demands of maps at your comfort level. A score of 41 for tapping speed means the maps at that level tend to ask for faster tapping than these replays show. It says nothing about your rank or hit percentage.

The profile covers Jumps, Spaced streams, Tapping speed, Stamina, Accuracy, Sliders, Reading and Consistency. **Star Levels** is an experimental alternative that estimates the map difficulty a skill can handle. You can change the measurement in Settings.

**Not enough data** means the app needs more evidence. If your comfort level is unknown, analyse clean finishes on at least three different maps. Try maps near your usual level that include the pattern you want to measure. An “at least” result gives a lower bound.

| If you want to know… | Open |
| --- | --- |
| Why a particular play broke combo | **Detailed Map Analysis** for misses and timestamps |
| Whether you land short or overshoot | **Aim** for the overaim and underaim maps, jump distances, angles, directions and screen areas |
| Which stream speeds cause trouble | **Tapping** for timing spread, early or late hits, key use and stamina |
| Why you lose sliders or struggle with dense sections | **Sliders & Reading** for length, slider speed and approach rate |
| What to change next | **Tips** for advice based on your replays |

## Make a playlist

For a quick suggestion, open **Skill Development**. For a skill you choose yourself, open **Goals & Training → Playlist for a skill**. Set **Target skill** and select **Show maps**.

For the sample profile in the README, try **Tapping speed**. Start in **Warm-up**, work through **Comfort**, then try a **Push** map. The list shows up to five maps per stage. Your playlist stays available when you switch pages. Completed maps leave the active list when you refresh it or restart.

**Fine-tune** lets you allow Hidden, Hard Rock or Double Time. Use the rate you'll actually play. Standard Double Time is 1.50×. The adjustable range is 1.10× to 2.00× in steps of 0.01×. If a stage is empty, check the reasons under it, relax the filters or choose a skill with more evidence.

## Play the maps

**osu!stable** — Close osu! before choosing **Add to my osu!stable collections**. The app backs up an existing collection database before merging. Download missing map sets separately and open the `.osz` files in osu!. You can also save a separate collection file.

**osu!lazer** — If the app detects the Windows executable, choose **Send the maps to lazer**. Let lazer finish importing, then choose **in lazer** next to a map and **Go to beatmap** in the game. If detection fails, use the map links or download the map sets from the stable tab.

Set the suggested mods and speed yourself: the list on the page shows them. Direct import into lazer brings in maps without creating a collection.

## Work towards a goal

Under **Play Goals**, choose **FC a map** to investigate what breaks your full combo, **Improve a mod** to train Hidden or Double Time, or **Farm PP** to explore map and mod combinations. A displayed performance point value describes a possible play on that map. Your account gain depends on your other scores.

The app may leave an estimate blank when it lacks comparable plays. If a map is out of reach, start with the suggested practice maps. For a longer plan, add a skill goal under **Goals & Training**.

## Track progress

In **Progress**, group plays by day, week or month and select a date range. Compare play time, new maps, accuracy, timing consistency, stream speed, difficult passes and full combos. Choose **All saved** to include earlier analyses.

An analysis saves a local progress record. Deleting the original replay later leaves that record in place.

## Check your setup

In **Setup Settings**, enter your tablet area and position or mouse sensitivity and DPI; the drawing under them shows your area on the tablet, or how far your mouse moves, as you type. Choose your keyboard type and enter any rapid-trigger or SayoDevice settings. The app uses these values to suggest changes to aim, audio offset or key settings.

Treat a suggestion as an experiment. Change one thing, play about 20 more maps and check again. Lazer records left and right input together across devices, so identifying keyboard versus mouse input requires stable replays.

## Data and downloads

Replay analysis runs locally. To analyse a replay, the app needs the matching beatmap. It can look up missing maps online and use public mirrors to download practice maps. If it cannot find a match, add the corresponding `.osu` file and scan again.

## Changes on main

The [development branch](https://github.com/DeMotione/osu-coach/tree/main) adds features beyond v0.10.3.

- When an analysis identifies a pattern it can search for, **Practise this** opens a focused playlist without mods. For example, **Tapping → Stream speed** can target the speeds where your timing spreads. Use **Whole skill instead** to broaden the search.
- **Settings → Missing beatmaps** can disable automatic downloads during analysis. Replays without matching local maps may then be skipped. Playlist downloads are a separate action.
- **Settings → osu! installs** lets you adjust folders. **FC a map** adds replay search and beatmap links. The updated star calculation can change your displayed level.
- **Fine-tune** adds an approach rate filter. The **Progress** calendar shows when you played.

[How scores work](technical.md#ratings-and-weighting) · [Report a problem](https://github.com/DeMotione/osu-coach/issues)
