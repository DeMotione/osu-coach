# osu! coach technical reference

[README](../README.md) · [Player guide](guide.md) · [Architecture rules](../AGENTS.md) · [Roadmap](../ROADMAP.md)

This reference describes the development branch at [b4aaf0b](https://github.com/DeMotione/osu-coach/tree/b4aaf0bf778a46fbbb11323973832777e82a9bc0). The [v0.10.3 installer](https://github.com/DeMotione/osu-coach/releases/tag/v0.10.3) comes from an earlier commit. The two versions share a version number and differ in behaviour. Use the tag for release-specific questions.

[Packages](#package-commands) · [Source setup](#run-from-source) · [CLI](#command-line) · [Analysis](#replay-analysis) · [Scoring](#ratings-and-weighting) · [Map selection](#map-selection) · [Architecture](#architecture) · [Development](#development) · [Packaging](#build-the-installers)

## Check a download

Download `SHA256SUMS.txt` alongside the package from the same GitHub release. Compare the entire SHA-256 digest for that filename. A matching checksum detects a different file. It cannot authenticate the publisher if both files came from a compromised source.

On Windows, use PowerShell in the download directory. Replace the sample version with the one you downloaded.

```powershell
Get-FileHash .\osu-coach-0.10.3-setup.exe -Algorithm SHA256
```

On Linux, look for an OK result for the package you intend to use.

```sh
sha256sum -c SHA256SUMS.txt --ignore-missing
```

## Package commands

For the Debian family, run the first command from the download directory. The second removes the application. Substitute the actual filename for a newer release.

```sh
sudo apt install ./osu-coach_0.10.3_amd64.deb
```

```sh
sudo apt remove osu-coach
```

For Arch and derivatives, install the downloaded package or remove it as needed.

```sh
sudo pacman -U ./osu-coach-0.10.3-1-x86_64.pkg.tar.zst
```

```sh
sudo pacman -R osu-coach
```

For an unattended all-users Windows install, run `msiexec /i osu-coach-0.10.3-x64.msi /qn` with administrator rights.

## Run from source

Use a fresh checkout. Run commands from the repository root unless a step changes directories. For this revision use **x86-64 Windows or Linux, CPython 3.11–3.14 and Node.js 22.12+** with npm. The Python manifest specifies a lower bound, while the [bundled 2026 calculator](../vendor/rosu-pp-2026/README.md) limits the available wheels. macOS and ARM need additional build work.

Run `run.bat` on Windows or `./run.sh` on Linux. The launchers build the web app and set up `.venv` before opening [localhost on port 8501](http://localhost:8501). The Windows launcher can remove an unusable existing `.venv`. Keep unrelated environments outside this checkout.

For a manual Linux setup, use the following commands.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -c constraints.txt -e ./backend
(cd frontend && npm ci && npm run build)
osu-coach ui
```

In Windows PowerShell, create the environment with `py -3.12 -m venv .venv` if you have Python 3.12, then use `.\.venv\Scripts\python.exe -m pip install -c constraints.txt -e ./backend`. Run `npm ci` and `npm run build` inside `frontend`, return to the root and run `.\.venv\Scripts\osu-coach.exe ui`.

Chrome and Edge can install the web app in its own window. The cached interface can open when the local server is down. Analysis still requires the server. Use `osu-coach ui --no-browser` to start it without launching a tab.

## Command line

Use the installed environment from the previous section. Adjust paths and names to your own files. Analysis can update local progress and remembered selections. Add `--offline` to an analysis to skip missing beatmap downloads.

```sh
osu-coach locate
osu-coach analyze --folder ./replays --player "Player Name" --json report.json
osu-coach analyze --latest 500
osu-coach analyze --since 7d --best
osu-coach analyze --level 6.2
osu-coach analyze --engine irt
osu-coach analyze --only a.osr --only b.osr --offline
osu-coach check replay.osr
osu-coach progress --player "Player Name"
osu-coach playlist speed --comfort 3 --stream-bpm 170
```

`--since` also accepts `session`, `30d` or a date in YYYY-MM-DD format. `--best` selects the best passed play per map and speed setup. Use `--all-replays` to switch back. Omit the replay argument to check the newest one.

Playlist skill names are `aim`, `flow_aim`, `speed`, `stamina`, `accuracy`, `sliders`, `reading`, `consistency`, `quadrant` and `general`. With `--comfort`, a playlist can run without replay analysis. The CLI uses its own playlist builder. The web playlist scoring below describes **Playlist for a skill**.

| Optional action | Command and effect |
| --- | --- |
| Download map sets | `osu-coach playlist speed --comfort 3 --download ./maps` writes map files. |
| Merge a collection | Close stable first. `osu-coach playlist aim --merge` changes the detected installation’s `collection.db` after backing up an existing database. |
| Export separately | `osu-coach playlist aim --collection ./practice.db` writes a collection file. |
| Send to lazer | `osu-coach playlist aim --lazer` downloads missing sets and launches or contacts lazer on Windows. |

The [lazer integration](../backend/src/osu_coach/infra/exports/lazer_import.py) checks the Windows file association and the default installation under `%LOCALAPPDATA%\osulazer\current`. Map sets pass through `lazer-maps` in the data directory. Lazer can defer imports during gameplay. The `osu://b/` link opens a difficulty page, with one more step to song select.

## Replay analysis

1. Read the stable or lazer `.osr` data and match the original beatmap. Missing map lookup can send a hash or map identifier to a remote service. See [beatmap sources](../backend/src/osu_coach/infra/beatmaps/sources.py) for mirrors and verification.
2. Re-simulate judgements using the recording client’s rules. The [stable simulator](../backend/src/osu_coach/domain/analysis/judge.py) handles hit windows, stacking, notelock, slider tracking and mods. The [lazer simulator](../backend/src/osu_coach/domain/analysis/judge_lazer.py) handles its hit policy, slider tails, the Classic mod, custom rates and failed plays. Older clients may use different rules. Replay sampling can miss movement between frames.
3. Derive note spacing, angles, directions, screen areas, rhythmic intervals, stream lengths and speeds, slider behaviour and density. Group misses by likely cause, including aim, early or late input, absent taps, losing the pattern and notelock.
4. Summarise each play once. Combine the summaries into a profile. Compare groups with the player’s usual results and require enough observations to flag a weak spot. A pattern needs a searchable map feature for focused practice.

The [previous README’s validation notes](https://github.com/DeMotione/osu-coach/blob/b4aaf0bf778a46fbbb11323973832777e82a9bc0/README.md#how-it-works) reported 99.6% stable judgement agreement on its test set. Of 111 lazer replays, 109 matched the main hit counts and 78 matched all 13 stored statistics plus maximum combo. Those historical results describe that sample only. For calibration, [reference_analysis.py](../backend/tools/reference_analysis.py) groups [reference plays](../backend/tools/reference_replays.md) by beatmap hash. Supply the replay files separately under `backend/tools/reference_replays/` and compare the measurements before and after a rating change.

## Ratings and weighting

The [level calculation](../backend/src/osu_coach/domain/player/levels.py) looks back 30 days from the newest replay, including the newest 15 if that window is smaller and enough plays exist. A qualifying play must be finished with at most two head misses per 100 objects. Group by map and mod setup, take each group’s median modified star rating, then the 75th percentile across at least three groups.

With fewer groups, the estimate uses the 75th percentile of qualifying plays. With no qualifying plays it uses the 25th percentile of available star ratings minus 0.4. Without a usable star rating the level is unknown. A provisional estimate can leave skills unmeasured.

A replay within 0.5★ of the reference has full weight. Beyond that band the weight falls along a Gaussian curve with σ = 0.5★. At distances of 1★, 1.5★ and 2★ it is approximately 61%, 14% and 1%. A manual level changes the Comfort Score reference. Star Levels measures each skill directly against maps.

- **Comfort Score** uses eight skills. The 50-point reference represents estimated map demand. A lower bound can appear if the maps never challenged a skill enough.
- **Star Levels** is experimental. The current [engine](../backend/src/osu_coach/domain/player/engines/irt/engine.py) scores seven skills and excludes Consistency. See the [model decisions and validation limits](star-scale-irt.md).
- **Timing evidence** from Double Time and Nightcore requires replay accuracy strictly above 88% for the accuracy rating. The same play can contribute to other skills.
- **Progress** uses unweighted periods. Comfort scores share a reference across periods. Star levels use the period’s plays. Skill metrics require at least five plays. A clean pass in the progress statistics allows up to five misses per 100 objects. The comfort estimate uses the stricter threshold above.

## Map selection

The pool builder targets about 50,000 ranked osu!standard difficulties. It prioritises maps at 6★ and above in the fetched set and splits remaining places between maps below 5★ and those from 5★ to 6★. Pattern statistics and mod variants are precomputed. The 2026 calculator provides stars and performance points. Per-note strain peaks still come from the separate released binding.

[Playlist ranking](../backend/src/osu_coach/domain/maps/skillset.py) filters by star window, relevance, approach rate, measured skill limits and any focus. Warm-up, Comfort and Push set different targets. For the scalar configuration score, let Δr be the star error, Δd the skill demand error, R the combined overload penalty and H the history factor.

```text
F = -(Δr / 0.2)² - (Δd / 20)² - R + 0.5 × (H - 1)
```

Higher values rank first. Matching completed play accuracy divided by 0.95 gives the history factor, capped at 1.10. The neutral default is 1. The score ranks practice options and has no probability interpretation.

Other assessed skills can exceed the rating by at most ten points outside warm-up. Warm-up allows no excess. Accuracy, reading and consistency are excluded from these secondary checks. Approach rate defaults near the typical value for the level, within 0.3, or to unrestricted with mods. Rate changes affect timing and BPM. Hard Rock changes geometry and difficulty. Experimental reading demand includes low-AR cost below 9.5, high-AR cost above 10.5 and a Hidden adjustment.

**Play Goals** distinguishes observed failures from inferred demands. Accuracy estimates require at least ten comparable completed plays on five distinct maps, with matching mods and client. A conditional full-combo pp value assumes a result. It cannot guarantee that result or predict account rank. Mod training may offer unassessed starter maps where evidence is sparse.

## Setup recommendations

The [setup rules](../backend/src/osu_coach/features/tips/rules/setup.py) compare actual and intended jump movement using scale, rotation and offset. The on-screen click view preserves constant offsets. Rotating clicks along each jump helps expose overshoot and undershoot.

- Aim calibration needs at least 200 jumps. A size or rotation change must move long-jump landings by at least 0.2 circle radii. Position uses 0.15 radii. A directional pattern requires at least 60% of 30 or more relevant misses.
- Audio checks require at least ten qualifying plays, 70% sharing the timing bias and an estimated gain of at least one percentage point in 300s. Stable uses the offset wizard.
- Key checks consider double presses, unused taps and early slider releases. Enter tablet centre coordinates, dimensions, DPI, actuation or rapid-trigger settings as applicable. SayoDevice uses its configured stroke, trigger, release, mode and upper and lower bounds.

## Architecture

The single-user stack combines a React and TypeScript interface, a FastAPI server and an optional Tauri shell. The browser build defaults to port 8501 on localhost. The desktop shell selects a free port for its embedded server. The API tracks scan and analysis state in one process. Long jobs expose progress through `GET /api/jobs/{id}`.

| Area | Responsibility |
| --- | --- |
| [Backend](../backend/src/osu_coach/) | Five layers in dependency order, from app through features, infra and common to domain. Independent feature slices call shared lower layers. Pure calculations take data as input. |
| [Frontend](../frontend/README.md) | Vite, React, TanStack Query and ECharts. Types come from the committed OpenAPI schema. The service worker caches the app shell and excludes API data. |
| [Desktop](../desktop/README.md) | Tauri starts the server, waits for health and stops it on exit. |
| [Packaging](../packaging/) | PyInstaller, icons, embedded server archive and release notes. |

The data directory stores settings, session state, cached analyses, per-play summaries and progress. `snapshot.json.gz` restores the previous pages while the session loads. `progress.sqlite` retains one record per saved replay. Set `OSU_COACH_CACHE` for an isolated data directory, `OSU_COACH_NO_AUTODETECT=1` to skip real installs, and `OSU_COACH_RECENT_DAYS=0` for older test replays. The default scan window is 366 days.

The API schema lives at `/api/openapi.json`. The optional [local API reference](http://localhost:8501/docs) loads Scalar from a CDN. Set `OSU_COACH_API_DOCS=0` to disable it.

## Development

Activate a fresh Python environment in the repository root with Node.js available. See the [Makefile](../Makefile) and [CI workflow](../.github/workflows/ci.yml) for the underlying commands.

| Task | Command |
| --- | --- |
| Install both projects | `make install` |
| Start the API and frontend | Run `make api` and `make web` in separate terminals. Vite serves port 5173. Restart the API after Python changes. |
| Run unit tests and static checks | `make test lint` |
| Regenerate the API contract after schema changes | `make openapi` |
| Build and run browser tests | `make e2e` with Chromium available and the active Python environment selected. |

On Windows, use the commands in [AGENTS.md](../AGENTS.md). For manual end-to-end testing set `OSU_COACH_PYTHON` to the installed interpreter and run `npm run build` followed by `npm run e2e` in `frontend`. Keep behaviour tests protected. Regenerate the API schema and types together. The CI matrix includes Python 3.11 and 3.13.

## Build the installers

Use a disposable build checkout. On Windows, install Rust, the Tauri prerequisites and WebView2, then run `desktop\src-tauri\build.bat` from the root. The [build script](../desktop/src-tauri/build.bat) clears prior build outputs, builds the frontend, generates icons, freezes the Python server with PyInstaller, packages the server archive and invokes Tauri with the embedded server feature. It produces setup, MSI and portable executables.

On compatible Linux systems, `bash packaging/build-deb.sh --no-install` builds the Debian package under `dist/`. The script can still install build dependencies. Omitting the flag installs the app too. Arch uses the [PKGBUILD](../packaging/arch/PKGBUILD) to repackage the Debian build. Run `makepkg -si` in `packaging/arch` to build and install locally.

## Release process

Maintainers run `bash packaging/bump-version.sh <version>` to align manifests, lockfiles, packaging and OpenAPI, then review those changes in a pull request. After merge, publishing an annotated `v<version>` tag starts the [release workflow](../.github/workflows/release.yml). It checks version consistency, builds and smoke-tests packages, and publishes them with [release notes](../packaging/release-notes.md) and checksums. Relevant pull requests exercise packaging without publishing. Recheck the README screenshot, release instructions and guide’s development-only notes when a new release ships.
