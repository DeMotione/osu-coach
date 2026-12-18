import io
import zipfile

import pytest

from tests.conftest import workspace

pytestmark = pytest.mark.usefixtures("_isolated")

PNG = b"\x89PNG\r\n\x1a\n"


def _osk(**files: bytes) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for k, v in files.items():
            z.writestr(k, v)
    return buf.getvalue()


def test_no_skin_at_first(client):
    assert client.get("/api/skins").json() == {"chosen": None, "skins": []}
    assert client.get("/api/skins/chosen").json() is None


def test_uploading_an_osk_imports_and_chooses_it(client):
    data = _osk(**{"skin.ini": b"[General]\nName: Mine\n[Colours]\nCombo1: 9,8,7\n", "hitcircle@2x.png": PNG})
    r = client.post("/api/skins/uploads", files={"file": ("mine.osk", data, "application/octet-stream")})
    assert r.status_code == 201
    listing = r.json()
    assert [(s["name"], s["source"], s["imported"]) for s in listing["skins"]] == [("Mine", "file", True)]
    assert listing["chosen"] == listing["skins"][0]["ref"]
    skin = client.get("/api/skins/chosen").json()
    assert skin["name"] == "Mine" and skin["ini"]["combo_colours"] == [[9, 8, 7]]
    url = skin["elements"]["hitcircle"]["url"]
    assert skin["elements"]["hitcircle"]["scale"] == 2
    image = client.get(url)
    assert image.status_code == 200 and image.content == PNG and image.headers["content-type"] == "image/png"
    assert client.get(url.rsplit("/", 1)[0] + "/meta.json").status_code == 404
    assert client.put("/api/skins/chosen", json={"ref": None}).json()["chosen"] is None
    assert client.get("/api/skins/chosen").json() is None


def test_a_stable_skin_is_imported_when_chosen(client, tmp_path):
    root = tmp_path / "osu"
    (root / "Skins" / "Blue").mkdir(parents=True)
    (root / "Skins" / "Blue" / "hitcircle.png").write_bytes(PNG)
    (root / "osu!.player.cfg").write_text("Skin = Blue\n", encoding="utf-8")
    workspace(client).update_settings(install_paths=[str(root)])
    workspace(client).installs(refresh=True)
    listing = client.get("/api/skins").json()
    assert listing["skins"] == [
        {"ref": "stable:Blue", "name": "Blue", "source": "stable", "imported": False, "in_use": True}
    ]
    listing = client.put("/api/skins/chosen", json={"ref": "stable:Blue"}).json()
    assert [(s["name"], s["imported"], s["in_use"]) for s in listing["skins"]] == [("Blue", True, True)]
    assert listing["chosen"].startswith("skin:")


def test_unknown_skins_and_files_are_refused(client):
    assert client.put("/api/skins/chosen", json={"ref": "stable:Nope"}).json()["code"] == "skin_not_found"
    assert client.put("/api/skins/chosen", json={"ref": "skin:nope"}).json()["code"] == "skin_not_found"
    assert client.get("/api/skins/nope/files/hitcircle.png").status_code == 404
    r = client.post("/api/skins/uploads", files={"file": ("x.osk", b"zip?", "application/octet-stream")})
    assert r.status_code == 422 and r.json()["code"] == "not_a_skin"
