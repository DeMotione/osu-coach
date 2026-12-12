"""I choose the osu! version I play (stable or lazer) in Settings, as in the setup guide, and osu! coach follows it:
a scan reads that version's replays (#189)."""

from pathlib import Path

import pytest

from osu_coach.features.library.schemas import ScanRequest
from osu_coach.features.library.service import scan_args
from osu_coach.infra.replays.detect import Install
from tests.conftest import workspace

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
