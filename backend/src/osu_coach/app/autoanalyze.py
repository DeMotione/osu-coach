"""Analyse new plays by themselves (#71).

A thread polls the osu! installs of the last scan for replays osu! saves while osu! coach runs
(:class:`~osu_coach.infra.replays.watch.ReplayWatcher`). A new one is added to the library (no rescan: the scan's other
files haven't changed), and when the saved Analyse choices (player, time range, newest N) take it in, the analysis
runs again with those choices as an ``analysis`` job: only the new replay is really analysed, the rest come from the
cache. Its result names the new plays, so the web app can say so. Busy with another job: it tries again later.
Off with the ``auto_analyse`` setting; nothing to watch in files-only mode or before a scan.

Once, after the first scan (at start-up, the last session's): the plays osu! saved while osu! coach was closed, which
the choices take in and which aren't analysed, are analysed the same way (#97) — only when something was analysed
before, so a first scan is never followed by an analysis nobody asked for.

osu! goes first: the player may be in the next map already. The thread and its jobs run at a low priority, and the
skill scores of the progress history (most of the work after one new play) wait until osu! is closed; a page that
shows them before that works them out when it is opened.
"""

from __future__ import annotations

import hashlib
import logging
import threading
from pathlib import Path
from typing import TYPE_CHECKING

from osu_coach.common.errors import ApiError, Busy
from osu_coach.features.library import session
from osu_coach.features.library.schemas import AnalysisRequest, AnalysisResult, NewPlay
from osu_coach.features.library.service import select
from osu_coach.features.progress.service import catch_up
from osu_coach.features.settings.service import app_settings
from osu_coach.infra import priority
from osu_coach.infra.replays import detect
from osu_coach.infra.replays.watch import ReplayWatcher

if TYPE_CHECKING:
    from osu_coach.app.workspace import Workspace
    from osu_coach.infra.jobs import Job, Reporter

log = logging.getLogger("osu_coach.app.autoanalyze")
POLL_S = 3.0


def saved_request(ws: Workspace) -> AnalysisRequest:
    """The analysis the Replays page would run now: its choices are saved in the settings."""
    s = app_settings(ws)
    return AnalysisRequest(
        player=s.player, latest=s.latest, date_range=s.date_range, date_from=s.date_from, date_to=s.date_to
    )


def _key(path: str) -> str | None:
    try:
        return hashlib.md5(Path(path).read_bytes()).hexdigest()  # the analysis cache's key (Library.analyze)
    except OSError:
        return None


class AutoAnalyzer:
    def __init__(self, ws: Workspace, interval: float = POLL_S):
        self.ws = ws
        self.interval = interval
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        self._watcher: ReplayWatcher | None = None
        self._watching: tuple = ()
        self._new: list[tuple[Path, str]] = []  # noticed, not in the library yet
        self._ready: list[str] = []  # in the library and in the analysis choices: to analyse
        self._caught_up = False  # the plays saved while osu! coach was closed were looked for
        self._scores_wait = True  # skill scores of the progress history may be due (from the last session, too)

    def start(self) -> None:
        self._thread = threading.Thread(target=self._run, name="auto-analyse", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        if self._thread is not None:
            self._thread.join(timeout=5)

    def _run(self) -> None:
        priority.lower_thread()
        while not self._stop.wait(self.interval):
            try:
                self.tick()
                self.rate_scores()
            except Exception:  # noqa: BLE001 - one bad poll must not end the watching
                log.exception("auto-analyse failed")

    def tick(self) -> Job | None:
        """One poll: notice new replays, add them, start the analysis when nothing else runs (returned)."""
        ws, args = self.ws, self.ws.scan_args
        if not app_settings(ws).auto_analyse or args is None or args.only or ws.library is None:
            self._watcher, self._watching, self._new, self._ready = None, (), [], []
            return None
        watching = tuple((i.kind, str(i.root)) for i in args.installs)
        if self._watcher is None or watching != self._watching:  # (re)start: only what osu! saves from now on
            self._watcher, self._watching = ReplayWatcher(args.installs), watching
            return None
        if not self._caught_up:
            try:
                with ws.gate.hold("Looking for new plays", brief=True):
                    self._ready += [p for p in self._missed() if p not in self._ready]
            except Busy:
                return None  # the start-up scan is still running: next time
            self._caught_up = True
        self._new += self._watcher.poll()
        if self._new:
            try:
                with ws.gate.hold("Adding your new play"):
                    self._ready += self._add(self._new)
            except Busy:
                return None  # a scan or an analysis is running: next time
            self._new = []
        if not self._ready:
            return None
        paths = list(self._ready)
        try:
            job = ws.jobs.start(
                "analysis",
                "Analysing your new play" if len(paths) == 1 else f"Analysing your {len(paths)} new plays",
                lambda report: self._analyze(paths, report),
                details={"automatic": True},
            )
        except Busy:
            return None
        self._ready = []
        return job

    def rate_scores(self) -> bool:
        """The skill scores left for later, once osu! is closed; whether there were any. Tried once per analysis: a
        page that shows them tries again."""
        if not self._scores_wait or self.ws.restoring or detect.is_osu_open():
            return False
        self._scores_wait = False
        return catch_up(self.ws)

    def _add(self, found: list[tuple[Path, str]]) -> list[str]:
        """Add the replays to the library; the ones the analysis choices take in (player, time range)."""
        lib = self.ws.library
        for kind in {k for _, k in found}:
            lib.add_files([p for p, k in found if k == kind], source=kind)
        paths = {str(p) for p, _ in found}
        req = saved_request(self.ws)
        try:
            sel = select(self.ws, req.player, int(req.latest), req.date_range, req.date_from, req.date_to)
        except ApiError:
            return []
        return [r["path"] for r in sel.refs if r["path"] in paths]

    def _missed(self) -> list[str]:
        """The replays the saved choices take in that aren't analysed (nor failed before): plays osu! saved while
        osu! coach was closed. None when nothing was analysed (a first scan)."""
        ws = self.ws
        if not ws.plays or ws.library is None:
            return []
        req = saved_request(ws)
        try:
            sel = select(ws, req.player, int(req.latest), req.date_range, req.date_from, req.date_to)
        except ApiError:
            return []
        keys = ws.library.replay_keys(sel.refs)
        analysed = {a.key for a in ws.plays}
        failed = {str(ref.get("path")) for ref, _ in ws.errors}
        return [
            str(r["path"])
            for r in sel.refs
            if (key := keys.get(str(r["path"]))) is not None and key not in analysed and str(r["path"]) not in failed
        ]

    def _analyze(self, paths: list[str], report: Reporter) -> AnalysisResult:
        priority.lower_thread()  # the job's own thread
        try:
            result = session.run_analysis(self.ws, saved_request(self.ws), report, scores_later=True)
        finally:
            self._scores_wait = True
        by_key = {a.key: a for a in self.ws.plays}
        new = []
        for path in paths:
            a = by_key.get(_key(path) or "")
            if a is not None:
                new.append(NewPlay(path=path, map=str(a.meta.map_name or a.meta.title or "a map")))
        return result.model_copy(update={"new_plays": new})
