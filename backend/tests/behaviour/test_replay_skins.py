"""The replay player draws with the player's own osu! skin when they choose one: a skin of osu!stable's Skins folder
(the one osu! is set to is marked), or one exported in osu!lazer, or an .osk they add; or with osu! coach's own look
(#199)."""

import io
import zipfile

import pytest

from tests.conftest import workspace

pytestmark = pytest.mark.usefixtures("_isolated")

PNG = b"\x89PNG\r\n\x1a\n"


def _osk(files: dict[str, bytes]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for k, v in files.items():
            z.writestr(k, v)
    return buf.getvalue()


def _installs(client, tmp_path):
    stable = tmp_path / "osu!"
    for name in ("Rafis", "Cookiezi"):
        folder = stable / "Skins" / name
        folder.mkdir(parents=True)
        (folder / "hitcircle@2x.png").write_bytes(PNG)
        (folder / "skin.ini").write_text("[Colours]\nCombo1: 255,0,128\n", encoding="utf-8")
    (stable / "osu!.me.cfg").write_text("Skin = Rafis\n", encoding="utf-8")
    lazer = tmp_path / "lazer"
    (lazer / "files").mkdir(parents=True)
    (lazer / "client.realm").write_bytes(b"")
    (lazer / "exports").mkdir()
    (lazer / "exports" / "My Lazer Skin.osk").write_bytes(_osk({"hitcircle.png": PNG, "approachcircle.png": PNG}))
    workspace(client).update_settings(install_paths=[str(stable), str(lazer)])
    workspace(client).installs(refresh=True)


def test_I_can_pick_a_skin_of_osu_stable_or_one_exported_in_lazer(client, tmp_path):
    _installs(client, tmp_path)
    listing = client.get("/api/skins").json()
    offered = {(s["name"], s["source"], s["in_use"]) for s in listing["skins"]}
    assert offered == {("Rafis", "stable", True), ("Cookiezi", "stable", False), ("My Lazer Skin", "lazer", False)}
    assert listing["chosen"] is None  # osu! coach's own look until I pick one
    for name in ("Rafis", "My Lazer Skin"):
        ref = next(s["ref"] for s in client.get("/api/skins").json()["skins"] if s["name"] == name)
        assert client.put("/api/skins/chosen", json={"ref": ref}).status_code == 200
        skin = client.get("/api/skins/chosen").json()
        assert skin["name"] == name
        image = client.get(skin["elements"]["hitcircle"]["url"])
        assert image.status_code == 200 and image.content == PNG
    rafis = client.put(
        "/api/skins/chosen", json={"ref": next(s["ref"] for s in listing["skins"] if s["name"] == "Rafis")}
    )
    skin = client.get("/api/skins/chosen").json()
    assert skin["ini"]["combo_colours"] == [[255, 0, 128]]  # its own colours
    assert skin["elements"]["hitcircle"]["scale"] == 2  # its HD image, drawn at its size
    assert rafis.json()["chosen"] == skin["ref"]


def test_I_can_add_a_skin_file_and_go_back_to_the_apps_own_look(client):
    r = client.post("/api/skins/uploads", files={"file": ("mine.osk", _osk({"hitcircle.png": PNG}), "application/zip")})
    assert r.status_code == 201 and client.get("/api/skins/chosen").json()["name"] == "mine"
    client.put("/api/skins/chosen", json={"ref": None})
    assert client.get("/api/skins/chosen").json() is None


def test_a_skin_that_cant_be_drawn_says_why(client):
    """osu!lazer's own skins (argon, triangles) have no images to draw with."""
    r = client.post("/api/skins/uploads", files={"file": ("argon.osk", _osk({"skin.ini": b"x"}), "application/zip")})
    assert r.status_code == 422 and "hit circle" in r.json()["detail"]
