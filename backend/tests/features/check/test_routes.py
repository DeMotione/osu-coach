"""Detailed Map Analysis: one replay on its own."""

import hashlib

import pytest

from osu_coach.features.check import service as svc
from osu_coach.features.check.service import background_file
from osu_coach.infra import progress
from osu_coach.infra.beatmaps.parser import audio_name, background_name, read_metadata
from osu_coach.infra.library import Library
from tests.conftest import MOT1ONE, make_client, plays_folder, sample_paths, scan, wait

pytestmark = pytest.mark.usefixtures("_isolated")


def _title(name):
    return read_metadata(sample_paths(name)[1])["Title"]


def _lazer(tmp_path):
    """A lazer data folder: its replays and maps are in the file store, named by their SHA-256, without .osr."""
    root = tmp_path / "lazer"
    (root / "files").mkdir(parents=True)
    (root / "client.realm").write_bytes(b"")
    for name in MOT1ONE:
        for p in sample_paths(name):
            data = p.read_bytes()
            h = hashlib.sha256(data).hexdigest()
            stored = root / "files" / h[0] / h[:2] / h
            stored.parent.mkdir(parents=True, exist_ok=True)
            stored.write_bytes(data)
    return root


def test_without_replays_says_what_to_do(client):
    lst = client.get("/api/check/replays").json()
    assert lst == {"available": False, "replays": [], "selected": None, "focus_md5": None, "only_map": False}


def test_shows_the_newest_replay_and_others_on_request(tmp_path, client):
    scan(client, plays_folder(tmp_path))
    lst = client.get("/api/check/replays").json()
    assert lst["available"] and len(lst["replays"]) == 3
    assert _title("mot1one__lazer_failed.osr") in lst["replays"][0]["map"]  # played last
    assert lst["selected"] == lst["replays"][0]["path"] and not lst["only_map"]
    report = client.post("/api/check/report", json={"path": lst["selected"], "online": False})
    assert report.status_code == 200, report.text
    r = report.json()
    s = r["summary"]
    assert _title("mot1one__lazer_failed.osr") in s["map"] and not s["completed"]
    assert any(v.startswith("Failed") for v in s["verdict"])
    for key in ("bpm", "ur", "ar", "od", "cs", "hp", "length_s"):
        assert s[key] is not None, key
    assert r["map_plays"]["rows"] and r["map_plays"]["rows"][0]["this"] in (True, False)
    oldest = lst["replays"][-1]["path"]
    other = client.post("/api/check/report", json={"path": oldest, "online": False}).json()
    assert _title("mot1one__lazer_nm.osr") in other["summary"]["map"]
    assert other["summary"]["misses"] == 2 and len([e for e in other["events"] if e["what"] == "miss"]) == 2
    assert all(len(e["timestamp"]) == 9 for e in other["events"])  # mm:ss:mmm
    assert other["timing"] and len(other["timing"]["time"]) == len(other["timing"]["error"])
    assert other["clicks_screen"]["view"] == "screen"


def test_opens_the_replay_chosen_elsewhere_with_its_maps_plays(tmp_path, client):
    folder = plays_folder(tmp_path)
    scan(client, folder)
    path = str(folder / "mot1one__lazer_dthd_spinner.osr")
    lst = client.get("/api/check/replays", params={"path": path, "only_map": True}).json()
    assert lst["selected"] == path and lst["only_map"]
    assert len(lst["replays"]) == 1 and _title("mot1one__lazer_dthd_spinner.osr") in lst["replays"][0]["map"]


def test_searches_every_replay_by_map_name(tmp_path, client, monkeypatch):
    monkeypatch.setattr(svc, "CHECK_LIST", 1)  # only the newest replay is listed without a search
    scan(client, plays_folder(tmp_path))
    newest = client.get("/api/check/replays").json()["replays"]
    assert len(newest) == 1 and "FLOWxGRANRODEO" not in newest[0]["map"]
    # any case, the words in any order, the artist and the difficulty too: the oldest replay is found
    found = client.get("/api/check/replays", params={"q": "  expert flowxgranrodeo "}).json()["replays"]
    assert [r["map"] for r in found] == ["FLOWxGRANRODEO – 7 -seven- -TV SIZE - [Expert]"]
    assert client.get("/api/check/replays", params={"q": "seven quaver"}).json()["replays"] == []
    assert len(client.get("/api/check/replays", params={"q": " "}).json()["replays"]) == 1  # no words: no search


def test_scanned_lazer_replays_are_checked(tmp_path, client):
    """Replays in lazer's file store have no .osr in their names; the scanned ones open all the same (#17)."""
    root = _lazer(tmp_path)
    assert client.post("/api/installs", json={"path": str(root)}).status_code == 201
    r = client.post("/api/library/scan", json={"mode": "library", "installs": [str(root)]})
    assert wait(client, r.json())["result"]["replays"] == 3
    lst = client.get("/api/check/replays").json()
    assert len(lst["replays"]) == 3 and not lst["replays"][0]["path"].endswith(".osr")
    oldest = lst["replays"][-1]["path"]
    opened = client.get("/api/check/replays", params={"path": oldest, "only_map": True})  # from the Replays page
    assert opened.status_code == 200, opened.text
    assert opened.json()["selected"] == oldest and opened.json()["only_map"]
    report = client.post("/api/check/report", json={"path": oldest, "online": False})
    assert report.status_code == 200, report.text
    assert _title("mot1one__lazer_nm.osr") in report.json()["summary"]["map"]


def test_installs_skipped_in_the_settings_are_not_scanned(tmp_path, client):
    root = client.post("/api/installs", json={"path": str(_lazer(tmp_path))}).json()["root"]
    client.patch("/api/settings", json={"skipped_installs": [root]})
    assert wait(client, client.post("/api/library/scan", json={"mode": "library"}).json())["result"]["replays"] == 0
    named = client.post("/api/library/scan", json={"mode": "library", "installs": [root]})  # a scan naming it reads it
    assert wait(client, named.json())["result"]["replays"] == 3
    client.patch("/api/settings", json={"skipped_installs": []})
    assert wait(client, client.post("/api/library/scan", json={"mode": "library"}).json())["result"]["replays"] == 3


def test_a_lazer_replay_read_before_the_scan_still_opens(tmp_path, client):
    """Found by the quick look at the installs before any scan, then a scan of other sources: it still opens."""
    client.post("/api/installs", json={"path": str(_lazer(tmp_path))})
    path = client.get("/api/check/replays").json()["selected"]  # nothing scanned: the newest replays of the installs
    folder = plays_folder(tmp_path)
    r = client.post("/api/library/scan", json={"mode": "library", "installs": [], "folders": [str(folder)]})
    assert wait(client, r.json())["status"] == "succeeded"
    lst = client.get("/api/check/replays", params={"path": path})
    assert lst.status_code == 200 and lst.json()["selected"] == path
    report = client.post("/api/check/report", json={"path": path, "online": False})
    assert report.status_code == 200, report.text


def test_a_lazer_replay_opens_again_after_a_restart_before_any_scan(tmp_path, client):
    """The page reopens a replay of an install after the app restarted: the quick look at the installs finds it."""
    client.post("/api/installs", json={"path": str(_lazer(tmp_path))})
    path = client.get("/api/check/replays").json()["selected"]
    with make_client(tmp_path / "cache") as fresh:
        lst = fresh.get("/api/check/replays", params={"path": path})
    assert lst.status_code == 200 and lst.json()["selected"] == path


def test_a_dropped_replay_is_checked_and_saved_in_the_history(tmp_path, client):
    rp, mp = sample_paths("mot1one__lazer_nm.osr")
    ups = client.post(
        "/api/uploads", files=[("files", (rp.name, rp.read_bytes())), ("files", (mp.name, mp.read_bytes()))]
    ).json()
    replay = next(u for u in ups if u["kind"] == "replay")
    beatmap = next(u for u in ups if u["kind"] == "beatmap")
    lst = client.get("/api/check/replays", params={"path": replay["path"]}).json()
    assert lst["available"] and lst["selected"] == replay["path"]
    # the map isn't in any library: the report finds it once it is added too
    from tests.conftest import workspace

    workspace(client).replay_library().add_files([beatmap["path"]])
    r = client.post("/api/check/report", json={"path": replay["path"], "online": False})
    assert r.status_code == 200, r.text
    assert _title("mot1one__lazer_nm.osr") in r.json()["summary"]["map"]
    conn = progress.connect(workspace(client).cache_dir)
    try:
        assert progress.players(conn) == [("Mot1one", 1)]
    finally:
        conn.close()


def test_the_replay_to_watch(tmp_path, client):
    """The player gets the notes as played, the cursor frame by frame and the moments to jump to (#199)."""
    scan(client, plays_folder(tmp_path))
    lst = client.get("/api/check/replays").json()
    nm = next(r for r in lst["replays"] if _title("mot1one__lazer_nm.osr") in r["map"])
    pb = client.post("/api/check/playback", json={"path": nm["path"], "online": False})
    assert pb.status_code == 200, pb.text
    p = pb.json()
    f = p["frames"]
    assert len(f["t"]) == len(f["x"]) == len(f["y"]) == len(f["keys"]) > 1000
    assert f["t"] == sorted(f["t"])
    assert p["start"] < p["notes"][0]["time"] < p["notes"][-1]["end_time"] <= p["end"] + 1000
    assert 0 < p["radius"] < 60 and p["preempt"] > p["fade_in"] > 0 and p["rate"] == 1.0
    sliders = [n for n in p["notes"] if n["kind"] == "slider"]
    assert sliders and all(len(n["path"]) >= 4 and len(n["path"]) % 2 == 0 for n in sliders)
    assert all(n["path"] == [] for n in p["notes"] if n["kind"] != "slider")
    assert [n["combo"] for n in p["notes"][:1]] == [1]
    # the same misses as the report, each with a time to jump to and words saying what happened
    report = client.post("/api/check/report", json={"path": nm["path"], "online": False}).json()
    misses = [m for m in p["mistakes"] if m["kind"] == "miss"]
    assert [m["time"] for m in misses] == [e["time"] for e in report["events"] if e["what"] == "miss"]
    assert all(m["label"].startswith("Miss: ") and len(m["timestamp"]) == 9 for m in misses)
    assert [m["time"] for m in p["mistakes"]] == sorted(m["time"] for m in p["mistakes"])


def test_a_replay_that_cant_be_watched(tmp_path, client):
    r = client.post("/api/check/playback", json={"path": str(tmp_path / "notes.txt")})
    assert r.status_code == 422 and r.json()["code"] == "not_a_replay"
    r = client.post("/api/check/playback", json={"path": str(tmp_path / "gone.osr")})
    assert r.status_code == 404 and r.json()["code"] == "replay_not_found"


def test_bad_paths(tmp_path, client):
    r = client.post("/api/check/report", json={"path": str(tmp_path / "notes.txt")})
    assert r.status_code == 422 and r.json()["code"] == "not_a_replay"
    r = client.post("/api/check/report", json={"path": str(tmp_path / "gone.osr")})
    assert r.status_code == 404 and r.json()["code"] == "replay_not_found"
    r = client.get("/api/check/replays", params={"path": str(tmp_path / "gone.osr")})
    assert r.status_code == 404


def test_only_known_replays_are_opened(tmp_path, client):
    rp, _ = sample_paths("mot1one__lazer_nm.osr")
    elsewhere = tmp_path / "elsewhere" / rp.name  # a real replay, but neither scanned nor uploaded
    elsewhere.parent.mkdir()
    elsewhere.write_bytes(rp.read_bytes())
    r = client.post("/api/check/report", json={"path": str(elsewhere), "online": False})
    assert r.status_code == 404 and r.json()["code"] == "replay_not_found"
    assert client.get("/api/check/replays", params={"path": str(elsewhere)}).status_code == 404


def test_a_missing_map_is_downloaded_as_the_settings_say(client, monkeypatch):
    asked = []
    monkeypatch.setattr(Library, "fetch_missing", lambda self, md5s, progress=None: asked.append(md5s) or 0)
    rp, _ = sample_paths("mot1one__lazer_nm.osr")
    up = client.post("/api/uploads", files=[("files", (rp.name, rp.read_bytes()))]).json()[0]
    client.post("/api/check/report", json={"path": up["path"]})
    assert len(asked) == 1  # on unless switched off
    client.patch("/api/settings", json={"download_maps": False})
    client.post("/api/check/report", json={"path": up["path"]})
    assert len(asked) == 1
    client.post("/api/check/report", json={"path": up["path"], "online": True})  # a request can still ask
    assert len(asked) == 2


def test_a_replay_without_its_map_offline(tmp_path, client):
    rp, _ = sample_paths("mot1one__lazer_nm.osr")
    up = client.post("/api/uploads", files=[("files", (rp.name, rp.read_bytes()))]).json()[0]
    r = client.post("/api/check/report", json={"path": up["path"], "online": False})
    assert r.status_code == 422 and r.json()["code"] == "check_failed" and "beatmap" in r.json()["detail"]


def test_the_background_of_the_replays_map_is_read_from_its_folder(tmp_path, client):
    """The replay player's background: the map's own image beside its .osu file, never a copy (#199)."""
    folder = plays_folder(tmp_path)
    scan(client, folder)
    nm = next(
        r for r in client.get("/api/check/replays").json()["replays"] if _title("mot1one__lazer_nm.osr") in r["map"]
    )
    pb = client.post("/api/check/playback", json={"path": nm["path"], "online": False}).json()
    assert pb["background"] is False and pb["set_id"] > 0
    r = client.get("/api/check/background", params={"path": nm["path"]})
    assert r.status_code == 404 and r.json()["code"] == "no_background"

    osu = folder / "mot1one__lazer_nm.osr.osu"
    name = background_name(osu.read_text(encoding="utf-8"))
    assert name
    (folder / name).write_bytes(b"\x89PNG an image")
    pb = client.post("/api/check/playback", json={"path": nm["path"], "online": False}).json()
    assert pb["background"] is True
    r = client.get("/api/check/background", params={"path": nm["path"]})
    assert r.status_code == 200 and r.content == b"\x89PNG an image"


def test_a_background_outside_the_maps_folder_is_never_served(tmp_path):
    folder = tmp_path / "map"
    folder.mkdir()
    (tmp_path / "secret.jpg").write_bytes(b"no")
    osu = folder / "map.osu"
    for line in ('0,0,"../secret.jpg",0,0', '0,0,"notes.txt",0,0'):
        text = f"osu file format v14\n\n[Events]\n{line}\n\n[HitObjects]\n"
        assert background_file(osu, text.encode()) is None


def test_the_music_of_the_replays_map_is_read_from_its_folder(tmp_path, client):
    """The replay player plays the map's own music from beside its .osu file, never a copy (#199)."""
    folder = plays_folder(tmp_path)
    scan(client, folder)
    nm = next(
        r for r in client.get("/api/check/replays").json()["replays"] if _title("mot1one__lazer_nm.osr") in r["map"]
    )
    assert client.post("/api/check/playback", json={"path": nm["path"], "online": False}).json()["audio"] is False
    r = client.get("/api/check/audio", params={"path": nm["path"]})
    assert r.status_code == 404 and r.json()["code"] == "no_audio"

    name = audio_name((folder / "mot1one__lazer_nm.osr.osu").read_text(encoding="utf-8"))
    assert name
    (folder / name).write_bytes(b"ID3 some music" * 100)
    assert client.post("/api/check/playback", json={"path": nm["path"], "online": False}).json()["audio"] is True
    r = client.get("/api/check/audio", params={"path": nm["path"]}, headers={"Range": "bytes=0-9"})
    assert r.status_code == 206 and r.content == b"ID3 some m"


def test_music_not_on_this_computer_is_downloaded_once_and_then_played(tmp_path, client, monkeypatch):
    """A map whose music isn't here (osu!lazer's) gets it downloaded for the replay player: its beatmap set from a
    mirror, of which only the song is kept (#199). With downloads off, nothing is asked of the internet."""
    import zipfile

    from osu_coach.infra.beatmaps import sources

    folder = plays_folder(tmp_path)
    scan(client, folder)
    nm = next(
        r for r in client.get("/api/check/replays").json()["replays"] if _title("mot1one__lazer_nm.osr") in r["map"]
    )
    name = audio_name((folder / "mot1one__lazer_nm.osr.osu").read_text(encoding="utf-8"))
    asked = []

    def fake_download(set_id, dest_dir, progress=None, stop=None):
        asked.append(set_id)
        dest_dir.mkdir(parents=True, exist_ok=True)
        osz = dest_dir / f"{set_id} Some - Song.osz"
        with zipfile.ZipFile(osz, "w") as z:
            z.writestr(name, b"ID3 the song" * 100)
            z.writestr("bg.jpg", b"an image")
        return osz

    monkeypatch.setattr(sources, "download_osz", fake_download)
    off = client.post("/api/check/playback", json={"path": nm["path"], "online": False}).json()
    assert off["audio"] is False and off["audio_download"] is False
    r = client.post("/api/check/music", json={"path": nm["path"], "online": False})
    assert r.status_code == 409 and r.json()["code"] == "offline"
    assert asked == []

    on = client.post("/api/check/playback", json={"path": nm["path"], "online": True}).json()
    assert on["audio"] is False and on["audio_download"] is True
    r = client.post("/api/check/music", json={"path": nm["path"], "online": True})
    assert r.status_code == 202, r.text
    job = wait(client, r.json())
    assert job["status"] == "succeeded" and job["kind"] == "map_music" and job["result"] == {"found": True}
    assert asked == [282345]

    again = client.post("/api/check/playback", json={"path": nm["path"], "online": True}).json()
    assert again["audio"] is True and again["audio_download"] is False
    r = client.get("/api/check/audio", params={"path": nm["path"]}, headers={"Range": "bytes=0-9"})
    assert r.status_code == 206 and r.content == b"ID3 the so"
    wait(client, client.post("/api/check/music", json={"path": nm["path"], "online": True}).json())
    assert asked == [282345]  # kept: not downloaded twice
