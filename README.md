<p align="center">
  <img src="frontend/public/pwa-192.png" width="64" alt="">
</p>

<h1 align="center">osu! coach</h1>

<p align="center">
  Turn your osu!std/lazer replays into a practice playlist.<br>
  Works with osu!stable and osu!lazer.
</p>

<p align="center">
  <strong><a href="https://github.com/DeMotione/osu-coach/releases/latest">Download for Windows or Linux</a></strong>
  · <a href="#installation">Installation help</a>
  · <a href="docs/guide.md">Player guide</a>
</p>

<p align="center">
  <img src="docs/skill-profile.png" width="740" alt="Example skill profile. Tapping speed scores 41 out of 100, below the reference of 50. Accuracy scores 77. Two skills lack enough data.">
</p>

In this sample profile, **Accuracy** has a Comfort Score of **42/100**. Maps at this level typically ask for 50, so try a accuracy playlist first to get to 50 points and then either focus on your strongest skillset or the next weakest one on the same star rate.

<p align="center">
  <img src="docs/osu-coach_preview.png" width="1106" alt="Web design preview">
</p>

## Player progress

Both players gained rank in the global rankings. This is where they stood since osu-coach creation when these screenshots were taken.

**goodfy** · `#41,096` global ranking · 6,944 pp (gained +430pp in 90 days)

![goodfy’s osu! profile showing a series of gains in global rank and 6,944 pp](docs/README-player_success_example_goodfy.png)

**Mot1one** · `#36,707` global ranking · 7,158 pp (gained +308pp in 90 days)

![Mot1one’s osu! profile showing a steep rise in global rank and 7,158 pp](docs/README-player_success_example_mot1one.png)

## Why osu-coach?

If you’ve hit a wall, don’t know what to work on, and **“just play more”** isn’t helping, **osu-coach** might. This is an in-depth replay analyser that uses an algorithm to give you scores in a point-based system; then, from a pre-calculated beatmap pool, you will get suggestions specifically that are made for you as warm-up, comfort and push categories.

NOTE: We recommend using osu! coach to improve your raw skillsets rather than focusing solely on farming pp!! 

## Installation

### Launcher

[![Download the launcher](https://img.shields.io/github/v/release/DeMotione/osu-coach?style=for-the-badge&color=ff66aa&label=Download%20the%20launcher&logo=github&logoColor=white)](https://github.com/DeMotione/osu-coach/releases/latest)

1. Download the file ending in `-setup.exe` from the [latest release](https://github.com/DeMotione/osu-coach/releases/latest).
2. Run the installer and follow the setup instructions.
3. Launch **osu-coach** and start analysing your replays.

> [!TIP]
> Everything you need is included in the installer. No additional software is required.

<details>
<summary><strong>🛠️ For developers — Run from source</strong></summary>

### Prerequisites

- [Python 3.14](https://www.python.org/downloads/) (64-bit, 3.11–3.14 supported)
- [Node.js LTS](https://nodejs.org/) (22.12 or newer)

### Getting started

1. [Download](https://github.com/DeMotione/osu-coach/archive/refs/heads/main.zip) and extract the repository, or clone it using Git.
2. Open the project folder.
3. Double-click `run.bat`.
4. Wait for the initial setup to finish.

On the first launch, **osu-coach** automatically installs all required
dependencies, builds the application and opens it in your default
browser at [localhost:8501](http://localhost:8501).

**Note:** The initial setup may take a few minutes. Keep the terminal
window open while using the application.

</details>

---

<p align="center">
  <a href="docs/guide.md#install">Installation help</a> ·
  <a href="https://github.com/DeMotione/osu-coach/issues">Report a problem</a> ·
  <a href="docs/technical.md">For developers</a> ·
  <a href="LICENSE">MIT licence</a>
</p>

<p align="center">
<a href="https://www.star-history.com/?repos=DeMotione%2Fosu-coach&amp;type=date&amp;legend=top-left">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=DeMotione/osu-coach&amp;type=Date&amp;theme=dark&amp;legend=top-left">
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=DeMotione/osu-coach&amp;type=Date&amp;legend=top-left">
    <img width="740" alt="GitHub stars over time for DeMotione/osu-coach" src="https://api.star-history.com/svg?repos=DeMotione/osu-coach&amp;type=Date&amp;legend=top-left">
  </picture>
</a>
</p>