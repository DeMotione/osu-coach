"""Star Levels doesn't rate consistency: no page offers or shows it under that engine (#166)."""

import pytest

from osu_coach.infra.map_pool import POOL_PATH
from tests.conftest import workspace

pytestmark = [
    pytest.mark.usefixtures("_isolated"),
    pytest.mark.skipif(not POOL_PATH.exists(), reason="bundled pool not built"),
]


def _skills(client, **params):
    playlist = client.get("/api/playlists", params=params).json()
    return playlist["skill"], [s["key"] for s in playlist["skills"]]


def test_star_levels_offer_no_consistency_playlist(analysed):
    # #166: consistency isn't on the star scale (it is how steadily you hold combo and accuracy), so Star Levels has
    # no star level to make its playlist around; Comfort Score still offers it
    assert "consistency" in _skills(analysed)[1]
    workspace(analysed).update_settings(rating_engine="irt")
    skill, skills = _skills(analysed)
    assert "consistency" not in skills and skill in skills
    # a consistency playlist chosen under Comfort Score becomes the one the playlist opens on, not an error
    assert _skills(analysed, skill="consistency", assessed="consistency,aim") == (skill, skills)
    sections = analysed.get("/api/maps/suggestions").json()["sections"]
    assert all(s["skill"] != "consistency" for s in sections)


def test_star_levels_show_no_consistency_anywhere(analysed):
    # #166: not on the Overview (no skill, strength or weakness), and no goal can be set or suggested for it;
    # Comfort Score still rates it
    assert any(s["key"] == "consistency" for s in analysed.get("/api/profile/overview").json()["skills"])
    workspace(analysed).update_settings(rating_engine="irt")
    overview = analysed.get("/api/profile/overview").json()
    assert [s["key"] for s in overview["skills"]] == [
        "aim",
        "flow_aim",
        "speed",
        "stamina",
        "accuracy",
        "sliders",
        "reading",
    ]
    assert "Consistency" not in overview["strengths"] + overview["weaknesses"]
    goals = analysed.get("/api/goals").json()
    shown = goals["skills"] + goals["weak_without_goal"] + goals["suggested"]
    assert all(g["skill" if "skill" in g else "key"] != "consistency" for g in shown)
    body = {"skill": "consistency", "target": 60, "deadline": "2099-01-01"}
    assert analysed.post("/api/goals", json=body).status_code == 422
