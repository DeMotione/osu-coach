"""osu! coach stays out of osu!'s way while I play: a play I just finished is analysed at a low priority, and the long
part of the work (rating my older months again) waits until I close osu!, or until I open a page that shows it."""

import os
import shutil
import sys
import threading
import time

import pytest

from osu_coach.app.autoanalyze import AutoAnalyzer
from osu_coach.domain.progress import periods
from osu_coach.features.library import session
from osu_coach.infra import priority, progress
from osu_coach.infra.replays import detect
from osu_coach.infra.replays.detect import Install
from tests.conftest import MOT1ONE, analyse, plays_folder, sample_paths, scan, workspace

pytestmark = pytest.mark.usefixtures("_isolated")


class Game:
    """osu! with osu! coach next to it: two of my plays are analysed, and I finish a third."""

    def __init__(self, client, tmp_path, monkeypatch):
        self.open = True
        self.rated = 0  # how often my older months were rated again
        monkeypatch.setattr(detect, "is_osu_open", lambda: self.open)
        monkeypatch.setattr(periods, "FEW_PLAYS", 3)  # the three sample plays make a month
        real = progress.rebuild_months

        def rebuild_months(*args, **kwargs):
            self.rated += 1
            return real(*args, **kwargs)

        client.app.state.auto_analyser.stop()  # the app's own would race the test's
        scan(client, plays_folder(tmp_path, MOT1ONE[:2]))
        analyse(client, player="Mot1one")
        self.ws = workspace(client)
        self.replays = tmp_path / "osu" / "Data" / "r"
        self.replays.mkdir(parents=True)
        self.ws.scan_args.installs = [Install("stable", tmp_path / "osu", replay_dirs=[self.replays])]
        self.coach = AutoAnalyzer(self.ws)
        self.coach.tick()
        monkeypatch.setattr(progress, "rebuild_months", rebuild_months)

    def finish_a_play(self):
        replay, beatmap = sample_paths(MOT1ONE[2])
        self.ws.library.add_files([beatmap])
        shutil.copy(replay, self.replays / MOT1ONE[2])
        later = time.time() + 5
        os.utime(self.replays, (later, later))
        job = next(j for j in (self.coach.tick() for _ in range(10)) if j is not None)
        end = time.monotonic() + 120
        while job.status == "running":
            assert time.monotonic() < end
            time.sleep(0.05)
        assert job.status == "succeeded", job.error
        return job


@pytest.fixture
def game(client, tmp_path, monkeypatch):
    return Game(client, tmp_path, monkeypatch)


def _all_my_months(client):
    return client.get("/api/progress", params={"replays": "all"}).json()


def test_my_new_play_counts_at_once_but_my_older_months_wait_until_i_close_osu(client, game):
    assert game.finish_a_play().result.analysed == 3
    assert client.get("/api/analysis").json()["analysed"] == 3
    assert not game.coach.rate_scores() and game.rated == 0  # osu! is still open
    game.open = False
    assert game.coach.rate_scores() and game.rated == 1
    assert not game.coach.rate_scores() and game.rated == 1  # once


def test_a_page_i_open_while_osu_runs_shows_my_scores_with_the_new_play(client, game):
    game.finish_a_play()
    assert game.rated == 0
    shown = _all_my_months(client)
    assert game.rated == 1
    assert sum(r["plays"] for r in shown["rows"]) == 3
    [month] = progress.monthly(progress.connect(game.ws.cache_dir), "Mot1one").to_dict("records")
    assert month["ur_single"] > 0  # saved with the scores (three plays are too few for a score itself)
    game.open = False
    game.coach.rate_scores()
    assert game.rated == 1 and _all_my_months(client) == shown  # nothing left to do, and nothing changes


def test_an_analysis_i_start_myself_does_all_of_it(client, game):
    game.finish_a_play()
    analyse(client, player="Mot1one")
    assert game.rated == 1


@pytest.mark.skipif(sys.platform not in ("win32", "linux"), reason="macOS has no priorities of threads")
def test_my_new_play_is_analysed_at_a_low_priority(game, monkeypatch):
    def thread_priority():
        if os.name == "nt":
            k = priority._kernel32()
            return -k.GetThreadPriority(k.GetCurrentThread())
        return os.getpriority(os.PRIO_PROCESS, threading.get_native_id())

    real, seen = session.run_analysis, []
    monkeypatch.setattr(session, "run_analysis", lambda *a, **k: seen.append(thread_priority()) or real(*a, **k))
    game.finish_a_play()
    assert seen[0] > thread_priority()  # lower than the app's own answers, and than osu!
