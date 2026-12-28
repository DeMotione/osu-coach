"""A map's background image (map-pool-practice/SPEC.md, "Reading the files": Map image)."""

import io
import zipfile

import pytest
from tests.conftest import RES, make_client

from osu_coach.features.map_pool_practice import service

pytestmark = pytest.mark.usefixtures("_isolated")

DIVE = (RES / "maps" / "da8aae79c8f3306b5d65ec951874a7fb.osu").read_bytes()  # names "587809.jpg"
QUAVER = (RES / "maps" / "a9cd07bfcaf628c6c5ef283be442b0a1.osu").read_bytes()  # names "bg.jpg"
JPEG = b"\xff\xd8\xff\xe0 a jpeg"
PNG = b"\x89PNG a png"


def osz(files: dict[str, bytes]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for name, data in files.items():
            z.writestr(name, data)
    return buf.getvalue()


def read(client, *files):
    r = client.post("/api/map-pool/files", files=[("files", (n, d)) for n, d in files])
    assert r.status_code == 200, r.text
    return r.json()


def images(out) -> dict[str, str | None]:
    return {d["name"]: d["image"] for m in out["maps"] for d in m["difficulties"]}


def test_each_difficulty_gets_the_image_its_file_names_ignoring_case(client):
    out = read(client, ("set.osz", osz({"a.osu": DIVE, "b.osu": QUAVER, "587809.JPG": JPEG, "BG.jpg": PNG})))
    found = images(out)
    assert found["FOUR DIMENSIONS"] != found["Yukiyo's Insane"]
    assert client.get(f"/api/map-pool/images/{found['FOUR DIMENSIONS']}").content == JPEG
    insane = found["Yukiyo's Insane"]
    r = client.get(f"/api/map-pool/images/{insane}")
    assert r.content == PNG and r.headers["content-type"] == "image/jpeg"  # named .jpg in the map


def test_no_image_when_the_osz_lacks_it(client):
    assert images(read(client, ("set.osz", osz({"a.osu": DIVE}))))["FOUR DIMENSIONS"] is None


def test_a_single_osu_has_no_image_without_the_osu_library(client):
    assert images(read(client, ("dive.osu", DIVE)))["FOUR DIMENSIONS"] is None


def test_a_single_osu_takes_the_image_from_its_folder_in_songs(tmp_path):
    folder = tmp_path / "Songs" / "1 xi - FREEDOM DiVE"
    folder.mkdir(parents=True)
    (folder / "map.osu").write_bytes(DIVE)
    (folder / "587809.jpg").write_bytes(JPEG)
    stored: list[bytes] = []

    def store(data: bytes, suffix: str) -> str:
        stored.append(data)
        return f"img{suffix}"

    out = service.read_files([("dive.osu", DIVE)], store, lambda md5: folder / "map.osu")
    assert out.maps[0].difficulties[0].image == "img.jpg" and stored == [JPEG]


def test_images_are_kept_after_a_restart_and_only_their_names_are_served(tmp_path, client):
    found = images(read(client, ("set.osz", osz({"a.osu": DIVE, "587809.jpg": JPEG}))))["FOUR DIMENSIONS"]
    assert make_client(tmp_path / "cache").get(f"/api/map-pool/images/{found}").content == JPEG
    for name in ("..%2Fsettings.json", "missing.jpg", "0" * 40 + ".gif"):
        assert client.get(f"/api/map-pool/images/{name}").status_code == 404
