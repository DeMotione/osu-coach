"""Similar Maps (map-pool-practice/SPEC.md, "What the search must find"): the bundled pool's maps in the slot's mod,
with the same AR, a similar BPM and star rating."""

import re

import pytest
from tests.conftest import RES

from osu_coach.domain.maps.pool_practice import AR_SAME, STAR_WINDOW, bpm_window

pytestmark = pytest.mark.usefixtures("_isolated")


def test_similar_maps_keep_the_rules_in_the_slots_mod(client):
    for body in (
        {"mod": "NM", "stars": 5.5, "bpm": 180, "ar": 9.0},
        {"mod": "DT", "stars": 6.5, "bpm": 270, "ar": 10.3},  # AR 9 with DT
        {"mod": "HR", "stars": 6.0, "bpm": 200, "ar": 10.0},
        {"mod": "FM", "stars": 5.0, "bpm": 170, "ar": 9.0},  # free mod plays as no mod
    ):
        r = client.post("/api/map-pool/similar", json=body)
        assert r.status_code == 200, r.text
        maps = r.json()["maps"]
        assert maps, body
        for m in maps:
            assert m["mods"] == ("NM" if body["mod"] == "FM" else body["mod"])
            assert m["rate"] == (1.5 if body["mod"] == "DT" else 1.0)
            assert abs(m["ar"] - body["ar"]) <= AR_SAME + 1e-6  # the same AR: never a lower one
            assert abs(m["bpm"] - body["bpm"]) <= bpm_window(body["bpm"]) + 1e-6
            assert abs(m["stars"] - body["stars"]) <= STAR_WINDOW + 1e-6
            assert m["why"].startswith(f"same AR {body['ar']:.1f}")
        assert [m["formula_score"] for m in maps] == sorted((m["formula_score"] for m in maps), reverse=True)


def test_the_map_to_train_is_not_similar_to_itself_and_no_fit_gives_none(client):
    first = client.post("/api/map-pool/similar", json={"mod": "NM", "stars": 5.5, "bpm": 180, "ar": 9.0}).json()["maps"]
    own = first[0]["md5"]
    again = client.post("/api/map-pool/similar", json={"mod": "NM", "stars": 5.5, "bpm": 180, "ar": 9.0, "md5s": [own]})
    assert own not in {m["md5"] for m in again.json()["maps"]}
    none = client.post("/api/map-pool/similar", json={"mod": "NM", "stars": 12.0, "bpm": 400, "ar": 3.3})
    assert none.status_code == 200 and none.json()["maps"] == []  # no filling with maps that don't fit


MAPS = RES / "maps"
KYOUAKU = (MAPS / "2f7ee8e31132e725b2332f09b57e2e6a.osu").read_bytes()  # long streams at 220 BPM
QUAVER = (MAPS / "a9cd07bfcaf628c6c5ef283be442b0a1.osu").read_bytes()  # sliders


def _like(client, raw: bytes) -> dict:
    """Upload the map, then ask for maps like it in NM, with its numbers and its patterns."""
    [m] = client.post("/api/map-pool/files", files=[("files", ("map.osu", raw))]).json()["maps"]
    d = m["difficulties"][0]
    body = {
        "mod": "NM",
        "stars": d["stars"]["nm"],
        "bpm": d["bpm"],
        "ar": round(d["ar"], 1),
        "md5s": [d["md5"]],
        "md5": d["md5"],
    }
    r = client.post("/api/map-pool/similar", json=body)
    assert r.status_code == 200, r.text
    return r.json()


def test_a_stream_map_gets_stream_maps_with_long_streams_at_its_stream_speed(client):
    out = _like(client, KYOUAKU)
    assert out["patterns"] and out["kind"][0] == "streams" and out["skill"] == "stamina"
    assert out["maps"]
    for m in out["maps"]:
        assert m["why"].startswith("streams like it (longest ")
        longest, speed = (int(x) for x in re.findall(r"longest (\d+) notes at (\d+) BPM", m["why"])[0])
        assert longest >= 40 and abs(speed - 220) <= 0.08 * 220 + 1


def test_a_slider_map_gets_slider_heavy_maps(client):
    out = _like(client, QUAVER)
    assert out["patterns"] and out["kind"][0] == "sliders" and out["skill"] == "sliders"
    assert out["maps"] and all(m["why"].startswith("slider-heavy like it") for m in out["maps"])


def test_without_the_maps_file_only_its_numbers_are_compared(client):
    body = {"mod": "NM", "stars": 5.5, "bpm": 180, "ar": 9.0, "md5": "0" * 32}
    out = client.post("/api/map-pool/similar", json=body).json()
    assert out["patterns"] is False and out["kind"] == [] and out["maps"]
