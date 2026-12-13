"""Server-side state of the app.

osu! coach is a single-user app running on the player's own computer, so the state of a session — the scanned
replay library, the analysed replays and the profile built from them — lives in this process, in one
:class:`Workspace`. Settings (choices that are remembered across starts) are in ``settings.json``
in the data folder, shared with the command line.
"""

from __future__ import annotations

import logging
import threading
from collections.abc import Callable
from functools import cache
from pathlib import Path
from typing import Any, TypeVar

from osu_coach import __version__
from osu_coach.common.errors import NoProfile
from osu_coach.config import Settings, default_cache_dir
from osu_coach.domain.player import PlaySummary, Profile, profile_for
from osu_coach.domain.player.engines import engine_name
from osu_coach.domain.player.setup import Setup
from osu_coach.domain.replays import eligibility, scope
from osu_coach.infra import clock, snapshot
from osu_coach.infra.code_fingerprint import fingerprint
from osu_coach.infra.jobs import BusyGate, JobManager
from osu_coach.infra.library import Library, ScanArgs
from osu_coach.infra.map_pool import load_pool
from osu_coach.infra.replays import detect
from osu_coach.infra.settings import UserSettings, load_settings, read_settings, save_settings
from osu_coach.infra.uploads import same_file

T = TypeVar("T")
CHECK_LATEST = 100  # replays read for a single-replay page when nothing was scanned yet
RESTORING = "Restoring your last session… This page fills in by itself in a moment."
SNAPSHOT_PAGES = 40  # the most pages a snapshot keeps (Where your clicks land has one per filter)

log = logging.getLogger(__name__)


@cache
def snapshot_version() -> str:
    """The code a snapshot's pages are of: the answers' shapes come from the slices' schemas and ``common``. Its
    numbers may be of older rating code: they are the last analysis, shown until the profile is built again."""
    return f"{__version__}-{fingerprint('osu_coach.common')}-{fingerprint('osu_coach.features')}"


class Workspace:
    def __init__(self, config: Settings):
        self.config = config
        self.cache_dir = Path(config.cache_dir or default_cache_dir())
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self.gate = BusyGate()
        self.jobs = JobManager(self.gate)
        self._settings_lock = threading.Lock()
        self._profile_lock = threading.Lock()
        self._installs: list[detect.Install] | None = None
        # the session: read through the properties below, changed only through the methods
        self._library: Library | None = None
        self._scan_args: ScanArgs | None = None
        self._plays: list[PlaySummary] = []
        self._errors: list[tuple[dict, str]] = []
        self._player_label = ""
        self._analysed_at: str | None = None
        self._restoring = False
        self._shown: snapshot.Snapshot | None = None  # the last session's pages, answered while it is restored
        self._kept: snapshot.Snapshot | None = None  # this profile's pages, saved for the next start
        self._snapshot_lock = threading.Lock()
        self._check_library: Library | None = None  # for single replays when nothing was scanned
        self._profile: Profile | None = None
        self._profile_sig: tuple | None = None
        self._memo: dict[str, Any] = {}

    # -------------------------------------------------------------- the session
    # Once the player has chosen the osu! version they play, the session shows that version only (#189): its replays
    # in the libraries, its analysed plays (and so the profile and every page built from it), its skipped replays.
    @property
    def library(self) -> Library | None:
        """The scanned replay library (None before a scan), listing the replays of the version chosen."""
        return self._following(self._library)

    @property
    def scan_args(self) -> ScanArgs | None:
        """What the last scan read (repeated at the next start)."""
        return self._scan_args

    @property
    def plays(self) -> list[PlaySummary]:
        """The analysed plays of the osu! version chosen (every one until a version is chosen), summarised."""
        client = self.chosen_client()
        return self._plays if client is None else [a for a in self._plays if a.meta.client == client]

    @property
    def analysed_any(self) -> bool:
        """Plays of either osu! version were analysed (or restored) in this session."""
        return bool(self._plays)

    @property
    def errors(self) -> list[tuple[dict, str]]:
        """The replays of the version chosen that could not be analysed, and why (those whose version isn't known,
        restored from an older session, too)."""
        client = self.chosen_client()
        if client is None:
            return self._errors
        return [(r, e) for r, e in self._errors if "is_lazer" not in r or eligibility.client_of(r) == client]

    @property
    def player_label(self) -> str:
        return self._player_label

    @property
    def restoring(self) -> bool:
        """The analysed plays of the last session are being brought back (at start-up)."""
        return self._restoring

    @property
    def analysed_at(self) -> str | None:
        """When the analysis of the plays ended (ISO 8601 UTC; None: not known)."""
        return self._analysed_at

    @property
    def snapshot_at(self) -> str | None:
        """While the last session is restored and its snapshot is shown: when its analysis ended (or when the
        snapshot was started, for one of a session that didn't say)."""
        shown = self._shown
        return shown.analysed_at if self._restoring and shown is not None else None

    def set_library(self, library: Library | None, args: ScanArgs | None) -> None:
        self._library, self._scan_args = library, args

    def set_restoring(self, restoring: bool) -> None:
        self._restoring = restoring
        if not restoring:
            self._shown = None  # the pages are answered from the profile again

    # -------------------------------------------------------------- settings
    def settings(self) -> UserSettings:
        return read_settings(self.cache_dir)

    def update_settings(self, **changes) -> dict:
        """Change some settings (read-modify-write under a lock, keeping every other key)."""
        with self._settings_lock:
            s = load_settings(self.cache_dir)
            s.update(changes)
            save_settings(s, self.cache_dir)
            return s

    def setup(self) -> Setup:
        """The player's setup; the osu! client falls back to :meth:`preferred_client`."""
        s = self.settings()
        setup = Setup(**{k: v for k, v in s.values.items() if k in Setup.__dataclass_fields__})
        if s.client not in ("stable", "lazer"):
            setup.client = self.preferred_client()
        return setup

    def chosen_client(self) -> str | None:
        """The osu! version the player chose (Settings, the setup guide): the only one the pages show (#189). None
        until chosen: every replay is shown."""
        client = self.settings().client
        return client if client in ("stable", "lazer") else None

    def preferred_client(self) -> str:
        """The client the player uses: saved setting, else what their analysed plays / installs say."""
        chosen = self.chosen_client()
        if chosen is not None:
            return chosen
        plays = self._plays  # until a version is chosen, every analysed play
        if plays:
            return "lazer" if sum(a.meta.client == "lazer" for a in plays) >= 0.5 * len(plays) else "stable"
        kinds = {i.kind for i in self.installs()}
        return "lazer" if kinds == {"lazer"} else "stable"

    # -------------------------------------------------------------- installs and the map pool
    def installs(self, refresh: bool = False) -> list[detect.Install]:
        """The osu! installs found on this computer and the folders the player entered (``install_paths``)."""
        if self._installs is None or refresh:
            extra = self.settings().install_paths or []
            self._installs = detect.find_installs(extra=[Path(p) for p in extra])
        return self._installs

    def client_installs(self) -> list[detect.Install]:
        """The installs of the osu! version the player plays (#189), whose replays a scan reads: all of them when
        none of that version is on this computer (as the setup guide shows them)."""
        installs = self.installs()
        client = self.preferred_client()
        mine = [i for i in installs if i.kind == client]
        return mine or installs

    def pool(self):
        return load_pool(cache_dir=self.cache_dir)  # cached by infra.map_pool (per file, its time and the code)

    # -------------------------------------------------------------- single replays (Detailed map analysis, Play goals)
    def replay_library(self) -> Library | None:
        """The scanned library, else a quick scan of the newest replays of the osu! version played on this computer
        (kept for later, until another version is chosen)."""
        if self._library is not None:
            return self.library
        client = self.chosen_client()
        if self._check_library is not None and self._check_library.client != client:
            self._check_library = None  # read for the other version: its installs aren't this one's
        if self._check_library is None:
            installs = self.client_installs()
            if not installs:
                return None
            lib = Library(self.cache_dir, client=client)
            for inst in installs:
                lib.add_install(inst, latest=CHECK_LATEST)
            self._check_library = lib
        return self._check_library

    def libraries(self) -> list[Library]:
        """The libraries a replay can be found in: the scanned one and the one for single replays."""
        return [self._following(lib) for lib in (self._library, self._check_library) if lib is not None]

    def _following(self, lib: Library | None) -> Library | None:
        """``lib`` listing the replays of the osu! version chosen now (it may have changed since it was read)."""
        if lib is not None:
            lib.client = self.chosen_client()
        return lib

    def open_replay(self, path: Path) -> tuple[Library, dict | None]:
        """The library to read the replay at ``path`` with (:meth:`replay_library`, else a new one for single
        replays) and the replay's header there, added if it wasn't yet; None: not an osu! replay. A replay opened by
        itself is read whatever osu! version saved it."""
        lib = self.replay_library()
        if lib is None:
            lib = self._check_library = Library(self.cache_dir, client=self.chosen_client())
        ref = next((r for r in lib.replays if same_file(r["path"], path)), None)
        if ref is None:
            lib.add_files([path])
            ref = next((r for r in lib.replays if same_file(r["path"], path)), None)
        return lib, ref

    # -------------------------------------------------------------- analyses and the profile
    def set_plays(
        self,
        plays: list[PlaySummary],
        errors: list[tuple[dict, str]],
        player_label: str,
        analysed_at: str | None = None,
    ):
        with self._profile_lock:
            self._plays, self._errors, self._player_label = list(plays), list(errors), player_label
            self._analysed_at = analysed_at
            self._profile, self._profile_sig, self._memo = None, None, {}

    # -------------------------------------------------------------- the snapshot of the pages (#97)
    def page_selection(self, keys: list[str] | None = None, player_label: str | None = None) -> dict[str, Any]:
        """What the Analysis pages depend on besides the code: the analysed plays (``keys``, else the current
        ones), their player, the osu! version chosen, All / Best replays, the level set by hand, the rating engine and
        the setup."""
        s = self.settings()
        return {
            "keys": list(keys) if keys is not None else [a.key for a in self._plays],
            "client": self.chosen_client(),
            "player_label": player_label if player_label is not None else self._player_label,
            "replay_set": self.replay_set(),
            "level_override": s.level_override,
            "rating_engine": self.rating_engine(),
            "setup": {k: v for k, v in s.values.items() if k in Setup.__dataclass_fields__},
        }

    def show_snapshot(self, keys: list[str], player_label: str) -> bool:
        """Answer the Analysis pages from the last session's snapshot while it is restored, when that snapshot is
        of this code and of these plays and choices. Whether it is."""
        shown = snapshot.load(self.cache_dir, snapshot_version())
        if shown is None or shown.selection != self.page_selection(keys, player_label):
            return False
        self._shown = shown
        return True

    def snapshot_page(self, page: str) -> Any | None:
        """The snapshot's answer to ``page`` (a request path with its query) while the last session is restored, and
        its choices are still the player's (none after e.g. the rating engine was changed meanwhile)."""
        shown = self._shown
        if not self._restoring or shown is None or page not in shown.pages:
            return None
        keys, label = shown.selection.get("keys", []), shown.selection.get("player_label", "")
        return shown.pages[page] if shown.selection == self.page_selection(keys, label) else None

    def keep_page(self, page: str, body: Any, selection: dict[str, Any]) -> None:
        """Keep the answer to ``page`` for the next start's snapshot, if it is of the current plays and choices
        (``selection``: :meth:`page_selection` when the page was asked for)."""
        if self._restoring or not self._plays or selection != self.page_selection():
            return
        with self._snapshot_lock:
            kept = self._kept
            if kept is None or kept.selection != selection:
                kept = self._kept = snapshot.Snapshot(selection, self._analysed_at or clock.now().isoformat())
            if kept.pages.get(page) == body or (page not in kept.pages and len(kept.pages) >= SNAPSHOT_PAGES):
                return
            kept.pages[page] = body
            try:
                snapshot.save(self.cache_dir, snapshot_version(), kept)
            except OSError:  # the snapshot is a convenience at the next start, never a reason to fail a page
                log.warning("could not save the snapshot of the pages", exc_info=True)

    def _signature(self) -> tuple:
        s = self.settings()
        return (s.replay_set or "all", s.level_override, self.rating_engine(), tuple(a.key for a in self.plays))

    def profile(self) -> Profile | None:
        """The profile of the analysed replays with the current choices (All / Best replays, level set by hand,
        rating engine: :func:`profile_for`), rebuilt when they change; None before anything was analysed or when
        *Best replays* is empty."""
        if not self.plays:
            return None
        sig = self._signature()
        with self._profile_lock:
            if self._profile_sig != sig:
                s = self.settings()
                self._profile = profile_for(self.plays, s.replay_set or "all", self.rating_engine(), s.level_override)
                self._profile_sig, self._memo = sig, {}
            return self._profile

    def require_profile(self) -> Profile:
        p = self.profile()
        if p is None:
            if self.plays:
                raise NoProfile(
                    "None of the analysed replays is a passed play, so Best replays is empty — switch to All replays."
                )
            if self.restoring:
                raise NoProfile(RESTORING)
            raise NoProfile()
        return p

    def memo(self, key: str, compute: Callable[[], T]) -> T:
        """A value computed from the current profile, kept until the profile changes."""
        self.profile()
        with self._profile_lock:
            sig = self._profile_sig
            if key in self._memo:
                return self._memo[key]
        value = compute()
        with self._profile_lock:
            if self._profile_sig == sig:  # not if the profile was rebuilt meanwhile
                self._memo[key] = value
        return value

    def rating_engine(self) -> str:
        """The rating engine chosen in the settings (``comfort`` unless a known other one is set)."""
        return engine_name(self.settings().rating_engine)

    def replay_set(self) -> str:
        rs = self.settings().replay_set or "all"
        return rs if rs in scope.REPLAY_SETS else "all"
