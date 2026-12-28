"""Watching a replay, its music is there whatever else the app is doing, and the hits sound as in my skin (#199)."""

import io
import zipfile

import pytest

from osu_coach.infra.beatmaps.parser import audio_name
from tests.conftest import plays_folder, scan, workspace

pytestmark = pytest.mark.usefixtures("_isolated")

PNG = b"\x89PNG\r\n\x1a\n"


def test_I_hear_the_music_of_a_replay_while_the_app_scans_or_analyses(tmp_path, client):
    folder = plays_folder(tmp_path)
    osu = folder / "mot1one__lazer_nm.osr.osu"
    (folder / audio_name(osu.read_text(encoding="utf-8"))).write_bytes(b"ID3 some music")
    scan(client, folder)
    gate = workspace(client).gate
    gate.acquire("Analysing replays")
    try:
        r = client.get("/api/check/audio", params={"path": str(folder / "mot1one__lazer_nm.osr")})
    finally:
        gate.release()
    assert r.status_code == 200 and r.content == b"ID3 some music"


@pytest.mark.parametrize(("ending", "kind"), [("wav", "audio/wav"), ("ogg", "audio/ogg"), ("mp3", "audio/mpeg")])
def test_the_hits_sound_as_in_the_skin_I_chose(client, ending, kind):
    osk = io.BytesIO()
    with zipfile.ZipFile(osk, "w") as z:
        z.writestr("hitcircle.png", PNG)
        z.writestr(f"normal-hitnormal.{ending}", b"a hit")
    client.post("/api/skins/uploads", files={"file": ("mine.osk", osk.getvalue(), "application/octet-stream")})
    hit = client.get("/api/skins/chosen").json()["elements"]["normal-hitnormal"]
    r = client.get(hit["url"])
    assert r.status_code == 200 and r.content == b"a hit" and r.headers["content-type"] == kind
