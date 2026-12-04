"""Play Goals: which maps each goal suggests (Improve → Play Goals)."""

import pytest

from osu_coach.infra.map_pool import POOL_PATH
from tests.conftest import wait, workspace

pytestmark = [
    pytest.mark.usefixtures("_isolated"),
    pytest.mark.skipif(not POOL_PATH.exists(), reason="bundled pool not built"),
]


def _goal(client, body):
    return wait(client, client.post("/api/play-goals", json={"online": False, **body}).json())["result"]


@pytest.mark.parametrize("mods", ["HD", "HR", "DT"])
def test_a_minimum_pp_from_farm_pp_never_empties_improve_a_mod(analysed, mods):
    # #170: the form kept Farm PP's Minimum PP, hidden on the other tabs, and the server applied it to every goal:
    # training maps give little pp, so every mod showed "No suitable covered maps"
    plain = _goal(analysed, {"goal": "mod", "training_mod": mods})
    left_over = _goal(analysed, {"goal": "mod", "training_mod": mods, "min_pp": 500})
    assert plain["recommendations"]
    assert [r["map"]["md5"] for r in left_over["recommendations"]] == [
        r["map"]["md5"] for r in plain["recommendations"]
    ]


def test_farm_pp_keeps_to_its_minimum_pp(analysed):
    result = _goal(analysed, {"goal": "farm", "farm_mods": ["NM", "DT"], "min_pp": 200})
    assert result["recommendations"] and all(r["pp"] >= 200 for r in result["recommendations"])


def test_maps_are_found_for_the_client_the_player_plays_on(analysed):
    # #170: the form always asked for lazer, so a stable player's own plays didn't count; without a client asked for,
    # it is the player's own (the sample player plays lazer), and the client setting wins
    assert _goal(analysed, {"goal": "mod", "training_mod": "HD"})["request"]["client"] == "lazer"
    workspace(analysed).update_settings(client="stable")
    result = _goal(analysed, {"goal": "mod", "training_mod": "HD"})
    assert result["request"]["client"] == "stable"
    assert result["recommendations"] and all(r["map"]["client"] == "stable" for r in result["recommendations"])
    # one asked for is kept
    assert _goal(analysed, {"goal": "mod", "training_mod": "HD", "client": "lazer"})["request"]["client"] == "lazer"
