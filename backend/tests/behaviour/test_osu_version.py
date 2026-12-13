"""I choose the osu! version I play (stable or lazer) in Settings, as in the setup guide, and osu! coach follows it:
a scan reads that version's replays, and every page shows that version's plays only (#189)."""

from pathlib import Path

import pytest

from osu_coach.features.library.schemas import ScanRequest
from osu_coach.features.library.service import scan_args
from osu_coach.infra.replays.detect import Install
from tests.conftest import MOT1ONE, OTHERS, analyse, plays_folder, scan, wait, workspace

pytestmark = pytest.mark.usefixtures("_isolated")


def _both_installed(client, monkeypatch):
    ws = workspace(client)
    found = [Install("stable", Path("C:/osu!")), Install("lazer", Path("C:/osu-lazer-data"))]
    monkeypatch.setattr(ws, "installs", lambda refresh=False: found)
    return ws


def test_the_version_chosen_in_settings_or_the_setup_guide_is_the_one_settings_shows(client):
    assert client.get("/api/settings").json()["client_chosen"] is False  # not asked yet: a guess
    assert client.patch("/api/settings", json={"client": "lazer"}).json()["client"] == "lazer"
    s = client.get("/api/settings").json()
    assert s["client"] == "lazer" and s["client_chosen"]
    assert client.get("/api/setup").json()["client"] == "lazer"  # the guide's and the setup's choice is the same one
    setup = {**client.get("/api/setup").json(), "client": "stable"}
    client.put("/api/setup", json=setup)
    assert client.get("/api/settings").json()["client"] == "stable"


@pytest.mark.parametrize("version", ["stable", "lazer"])
def test_a_scan_reads_the_replays_of_the_version_i_play(client, monkeypatch, version):
    ws = _both_installed(client, monkeypatch)
    client.patch("/api/settings", json={"client": version})
    args = scan_args(ws, ScanRequest())
    assert [i.kind for i in args.installs] == [version]


def test_a_scan_reads_every_install_when_none_of_my_version_is_found(client, monkeypatch):
    ws = workspace(client)
    monkeypatch.setattr(ws, "installs", lambda refresh=False: [Install("stable", Path("C:/osu!"))])
    client.patch("/api/settings", json={"client": "lazer"})
    assert [i.kind for i in scan_args(ws, ScanRequest()).installs] == ["stable"]


# ------------------------------------------------------------------ only my version's data (#189, follow-up)
# The sample plays: Mot1one's three are lazer replays, the other two players' are stable ones.
STABLE_KEYS, LAZER_KEYS = {"K1", "K2", "M1", "M2"}, {"L", "R"}


def _switch(client, version):
    r = client.post("/api/settings/client", json={"client": version})
    assert r.status_code == 200, r.text
    job = r.json()["job"]
    return wait(client, job) if job else None


def _keys(client) -> set[str]:
    keys = client.get("/api/profile/tapping").json()["keys"]
    return {s["key"] for group in ("streams", "other") for s in keys[group]["shares"] if s["share"] > 0}


def _both_versions_analysed(tmp_path, client):
    scan(client, plays_folder(tmp_path, MOT1ONE + OTHERS))
    analyse(client, player="*")
    assert client.get("/api/analysis").json()["analysed"] == 5  # no version chosen yet: every replay


def test_switching_my_version_shows_only_that_versions_plays_on_every_page(tmp_path, client):
    """Switching to osu!stable changed nothing shown, and the Keys card kept lazer's L / R."""
    _both_versions_analysed(tmp_path, client)
    assert _switch(client, "stable")["status"] == "succeeded"
    assert client.get("/api/analysis").json()["analysed"] == 2
    assert _keys(client) and _keys(client) <= STABLE_KEYS  # never lazer's L / R
    assert _switch(client, "lazer")["status"] == "succeeded"
    assert client.get("/api/analysis").json()["analysed"] == 3
    assert _keys(client) and _keys(client) <= LAZER_KEYS


def test_my_progress_shows_the_plays_of_my_version_only(tmp_path, client):
    _both_versions_analysed(tmp_path, client)
    _switch(client, "lazer")
    assert [p["name"] for p in client.get("/api/progress/players").json()] == ["Mot1one"]
    _switch(client, "stable")
    assert "Mot1one" not in [p["name"] for p in client.get("/api/progress/players").json()]


def test_a_scan_lists_only_my_versions_replays_and_says_the_others_were_left_out(tmp_path, client):
    _switch(client, "lazer")  # before any scan: the choice is saved, nothing to read again
    job = scan(client, plays_folder(tmp_path, MOT1ONE + OTHERS))
    assert [p["name"] for p in client.get("/api/library").json()["players"]] == ["Mot1one"]
    assert any("osu!stable" in w and "left out" in w for w in job["result"]["warnings"])


def test_with_no_replays_of_my_version_no_page_shows_the_other_versions(analysed):
    """The sample player plays lazer: choosing stable shows none of their plays, and says why."""
    job = _switch(analysed, "stable")
    assert job["status"] == "succeeded" and any("osu!lazer" in w for w in job["result"]["warnings"])
    assert analysed.get("/api/profile/tapping").status_code == 409  # nothing analysed of osu!stable


def test_switching_my_version_reads_and_analyses_its_replays_under_the_analysis_screen(tmp_path, client):
    """After a scan without an analysis, switching only read the replays again: the Replays page kept the other
    version's scan, said no replays were found, and nothing was analysed until I pressed Analyse."""
    scan(client, plays_folder(tmp_path, MOT1ONE + OTHERS))
    job = _switch(client, "lazer")
    # an analysis I started, so the app is covered by the analysis screen until it is done
    assert job["kind"] == "analysis" and not job["automatic"] and job["status"] == "succeeded"
    assert [p["name"] for p in client.get("/api/library").json()["players"]] == ["Mot1one"]
    assert client.get("/api/analysis").json()["analysed"] == 3
