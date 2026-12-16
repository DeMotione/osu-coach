"""Reading a map pool's .osu / .osz files (map-pool-practice/SPEC.md, "Reading the files")."""

import io
import zipfile

import pytest
from tests.conftest import RES

pytestmark = pytest.mark.usefixtures("_isolated")

MAPS = RES / "maps"
FREEDOM_DIVE = (MAPS / "da8aae79c8f3306b5d65ec951874a7fb.osu").read_bytes()
QUAVER = (MAPS / "a9cd07bfcaf628c6c5ef283be442b0a1.osu").read_bytes()
SEVEN = (MAPS / "87dfd53828919571ac88a8ac10cc9c1f.osu").read_bytes()


def osz(*files: bytes) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for i, data in enumerate(files):
            z.writestr(f"diff {i}.osu", data)
        z.writestr("audio.mp3", b"not a map")
    return buf.getvalue()


def read(client, *files: tuple[str, bytes]):
    r = client.post("/api/map-pool/files", files=[("files", (name, data)) for name, data in files])
    assert r.status_code == 200, r.text
    return r.json()


def test_one_osu_is_one_map_with_one_difficulty(client):
    out = read(client, ("dive.osu", FREEDOM_DIVE))
    assert out["skipped"] == []
    [m] = out["maps"]
    assert m["title"] == "FREEDOM DiVE"
    [d] = m["difficulties"]
    assert d["name"] == "FOUR DIMENSIONS"
    assert d["bpm"] == pytest.approx(222.22, abs=0.01)
    assert d["ar"] == 9
    assert 240 < d["length"] < 260
    stars = d["stars"]
    assert stars["nm"] > 7
    assert stars["dt"] > stars["nm"] and stars["hr"] > stars["nm"]
    assert stars["hd"] >= stars["nm"]


def test_an_osz_is_one_map_with_every_difficulty_hardest_first(client):
    out = read(client, ("set.osz", osz(SEVEN, FREEDOM_DIVE, QUAVER)))
    [m] = out["maps"]
    names = [d["name"] for d in m["difficulties"]]
    assert sorted(names) == sorted(["Expert", "FOUR DIMENSIONS", "Yukiyo's Insane"])
    stars = [d["stars"]["nm"] for d in m["difficulties"]]
    assert stars == sorted(stars, reverse=True)


def test_a_file_that_cant_be_read_is_skipped_and_the_others_kept(client):
    out = read(
        client,
        ("notes.txt", b"hello"),
        ("broken.osu", b"osu file format v14\n[HitObjects]\nnot,a,map"),
        ("broken.osz", b"not a zip"),
        ("dive.osu", FREEDOM_DIVE),
    )
    assert out["skipped"] == ["notes.txt", "broken.osu", "broken.osz"]
    assert [m["title"] for m in out["maps"]] == ["FREEDOM DiVE"]


def test_the_same_map_is_not_added_twice(client):
    out = read(client, ("set.osz", osz(FREEDOM_DIVE, QUAVER)), ("dive.osu", FREEDOM_DIVE), ("again.osu", QUAVER))
    assert len(out["maps"]) == 1 and out["skipped"] == []


def test_an_old_map_without_approach_rate_uses_overall_difficulty(client):
    lines = [ln for ln in FREEDOM_DIVE.decode("utf-8-sig").splitlines() if not ln.startswith("ApproachRate")]
    od = next(float(ln.split(":")[1]) for ln in lines if ln.startswith("OverallDifficulty"))
    [m] = read(client, ("old.osu", "\n".join(lines).encode()))["maps"]
    assert m["difficulties"][0]["ar"] == od
