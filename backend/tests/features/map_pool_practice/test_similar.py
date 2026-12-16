"""Similar Maps (map-pool-practice/SPEC.md, "What the search must find"): the bundled pool's maps in the slot's mod,
with the same AR, a similar BPM and star rating."""

import re

import pytest
from tests.conftest import RES, workspace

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
MYTHOLOGIA = (MAPS / "e0d805c891bf0e18ecb543435c6625f7.osu").read_bytes()  # bursts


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


def test_learning_fundamentals_steps_are_the_same_patterns_made_easier(client):
    [m] = client.post("/api/map-pool/files", files=[("files", ("map.osu", KYOUAKU))]).json()["maps"]
    d = m["difficulties"][0]
    stars, bpm, ar = d["stars"]["nm"], d["bpm"], round(d["ar"], 1)
    body = {"mod": "NM", "stars": stars, "bpm": bpm, "ar": ar, "md5s": [d["md5"]], "md5": d["md5"]}
    out = client.post("/api/map-pool/similar", json=body).json()
    assert out["step1"] and out["step2"]
    for row in out["step1"]:  # Step 1: lower stars at the same AR (a tenth lower at most) and a similar BPM
        assert stars - 2.0 - 1e-6 <= row["stars"] <= stars - 0.4 + 1e-6
        assert ar - 0.1 - 1e-6 <= row["ar"] <= ar + 0.05 + 1e-6
        assert abs(row["bpm"] - bpm) <= bpm_window(bpm) + 1e-6
        assert row["why"].startswith("streams like it") and row["goal"] == "Step 1"
    for row in out["step2"]:  # Step 2: the map slowed down: lower BPM, and the AR follows it down
        assert bpm - 40 - 1e-6 <= row["bpm"] <= bpm - 10 + 1e-6
        assert ar - 0.6 - 1e-6 <= row["ar"] <= ar + 0.05 + 1e-6
        assert row["stars"] < stars
        assert row["why"].startswith("streams like it") and row["goal"] == "Step 2"
    step2_ars = sorted(r["ar"] for r in out["step2"])
    assert step2_ars[len(step2_ars) // 2] < ar  # most of them at a lower AR, as the map slowed down has
    assert not {r["md5"] for r in out["step1"]} & {r["md5"] for r in out["step2"]}  # each map in one step


def test_a_low_ar_with_no_map_at_it_is_found_with_difficulty_adjust_for_lazer_players(client):
    """No pool map plays like a high-star map at AR 6: for a lazer player, maps with its patterns at any AR, to play
    with Difficulty Adjust set to AR 6; a stable player (no such mod) gets none."""
    raw = re.sub(r"(?m)^ApproachRate:.*$", "ApproachRate:6", MYTHOLOGIA.decode("utf-8-sig")).encode()
    [m] = client.post("/api/map-pool/files", files=[("files", ("map.osu", raw))]).json()["maps"]
    d = m["difficulties"][0]
    body = {"mod": "NM", "stars": d["stars"]["nm"], "bpm": d["bpm"], "ar": 6.0, "md5s": [d["md5"]], "md5": d["md5"]}

    stable = client.post("/api/map-pool/similar", json=body).json()
    assert stable["adjusted"] == [] and stable["maps"] == []

    workspace(client).update_settings(client="lazer")
    lazer = client.post("/api/map-pool/similar", json=body).json()
    assert "similar" in lazer["adjusted"] and lazer["maps"]
    for row in lazer["maps"]:
        assert row["mods"] == "Difficulty Adjust" and row["ar"] == 6.0
        assert "AR 6.0 with Difficulty Adjust (its own " in row["why"] and row["why"].startswith("bursts like it")


def test_a_dt_slot_looks_at_lazers_custom_speeds_with_each_map_once(client):
    """lazer's DT can be set to any speed: in the range asked for, each map once at its best speed, with the slot's
    numbers; the speeds only add maps (every map that fits at 1.5× stays, at 1.5×, first); osu!stable's DT is always
    1.5×."""
    [m] = client.post("/api/map-pool/files", files=[("files", ("map.osu", KYOUAKU))]).json()["maps"]
    d = m["difficulties"][0]
    ar = d["ar"]
    ms = (1200 - 150 * (ar - 5) if ar > 5 else 1800 - 120 * ar) / 1.5
    dt_ar = round(5 + (1200 - ms) / 150 if ms < 1200 else (1800 - ms) / 120, 1)
    body = {
        "mod": "DT",
        "stars": d["stars"]["dt"],
        "bpm": d["bpm"] * 1.5,
        "ar": dt_ar,
        "md5s": [d["md5"]],
        "md5": d["md5"],
        "rates": [1.2, 2.0],
    }
    stable = client.post("/api/map-pool/similar", json=body).json()["maps"]
    assert stable and {m["rate"] for m in stable} == {1.5}

    workspace(client).update_settings(client="lazer")
    lazer = client.post("/api/map-pool/similar", json=body).json()["maps"]
    only = client.post("/api/map-pool/similar", json={**body, "rates": [1.5, 1.5]}).json()["maps"]
    assert len(lazer) > len(only)
    assert len({m["md5"] for m in lazer}) == len(lazer)  # each map once
    assert len({m["rate"] for m in lazer}) > 1
    at = {m["md5"]: m["rate"] for m in lazer}
    assert all(at.get(m["md5"]) == 1.5 for m in only)  # the speeds only add maps ...
    assert all(m["rate"] == 1.5 for m in lazer[: len(only)])  # ... after the 1.5× ones
    for m in lazer:
        assert m["mods"] == "DT" and 1.2 - 1e-6 <= m["rate"] <= 2.0 + 1e-6
        assert abs(m["ar"] - dt_ar) <= AR_SAME + 1e-6
        assert abs(m["bpm"] - body["bpm"]) <= bpm_window(body["bpm"]) + 1e-6
        assert abs(m["stars"] - body["stars"]) <= STAR_WINDOW + 1e-6
    bad = client.post("/api/map-pool/similar", json={**body, "rates": [2.0, 1.2]})
    assert bad.status_code == 422


def test_the_ar_step_2_aims_at_is_the_maps_slowed_down():
    from osu_coach.domain.maps.pool_practice import slowed_ar

    assert float(slowed_ar(10.3, 270, 250)) == pytest.approx(10.1, abs=0.06)
    assert float(slowed_ar(9.7, 200, 180)) == pytest.approx(9.35, abs=0.06)
    assert float(slowed_ar(9.0, 200, 200)) == pytest.approx(9.0)
