"""Progress by month / week / day and skill goals."""

import dataclasses
import datetime as dt

import pytest

from osu_coach.domain.player.messages import Message
from osu_coach.domain.player.records import SkillRating
from osu_coach.infra import clock, progress
from osu_coach.infra.settings import load_settings, save_settings
from tests.conftest import workspace

pytestmark = pytest.mark.usefixtures("_isolated")

NOW = dt.datetime(2026, 6, 15, 12, tzinfo=dt.UTC)  # noon: the same day in every time zone the tests run in
TODAY = NOW.astimezone().date()


@pytest.fixture(autouse=True)
def _pinned_clock(monkeypatch):
    monkeypatch.setattr(clock, "now", lambda: NOW)


def test_nothing_saved_yet(client):
    assert client.get("/api/progress/players").json() == []
    r = client.get("/api/progress")
    assert r.status_code == 404 and r.json()["code"] == "no_history"


def test_progress_by_period(analysed):
    assert analysed.get("/api/progress/players").json() == [{"name": "Mot1one", "plays": 3}]
    m = analysed.get("/api/progress").json()
    assert m["player"] == "Mot1one" and m["period"] == "month"
    assert m["first_day"].startswith("2026-09")
    assert "skill_reference_stars" in m  # null here: three plays are too few for skill ratings
    row = m["rows"][-1]
    assert row["key"] == "2026-09" and row["plays"] == 3 and row["few_plays"]
    assert set(row["skills"]) >= {"aim", "speed", "accuracy"}
    assert row["max_stars_passed"] is None or " [" in row["max_stars_passed_map"]  # #99: names the map
    days = analysed.get("/api/progress", params={"period": "day"}).json()["rows"]
    assert sum(r["plays"] for r in days) == 3 and all(len(r["key"]) == 10 for r in days)
    weeks = analysed.get("/api/progress", params={"period": "week"}).json()["rows"]
    assert all("-W" in r["key"] for r in weeks)
    plays = analysed.get("/api/progress/plays", params={"key": "2026-09"}).json()
    assert len(plays) == 3 and {p["result"] for p in plays} <= {"full combo", "passed", "failed"}
    assert "failed" in {p["result"] for p in plays}
    assert [p["played_at"] for p in plays] == sorted((p["played_at"] for p in plays), reverse=True)


def test_progress_range_and_players(analysed):
    none = analysed.get("/api/progress", params={"since": "2020-01-01", "until": "2020-01-31"}).json()
    assert none["rows"] == []
    r = analysed.get("/api/progress", params={"since": "2026-10-01", "until": "2026-09-01"})
    assert r.status_code == 422 and r.json()["code"] == "invalid_date_range"
    assert analysed.get("/api/progress", params={"player": "nobody"}).status_code == 404
    assert analysed.get("/api/progress", params={"period": "year"}).status_code == 422
    assert analysed.get("/api/progress", params={"replays": "some"}).status_code == 422


def test_progress_follows_the_analysed_replays(analysed):
    """#92: with only the latest replays analysed, Progress shows those (not the whole saved history)."""
    ws = workspace(analysed)
    newest = sorted(ws.plays, key=lambda a: a.meta.date)[1:]  # e.g. "latest 2" after "All" saved 3
    ws.set_plays(newest, [], ws.player_label)
    m = analysed.get("/api/progress").json()
    assert m["replays"] == "analysed" and m["analysed_plays"] == 2
    assert sum(r["plays"] for r in m["rows"]) == 2
    everything = analysed.get("/api/progress", params={"replays": "all"}).json()
    assert everything["replays"] == "all" and sum(r["plays"] for r in everything["rows"]) == 3
    key = m["rows"][-1]["key"]
    assert len(analysed.get("/api/progress/plays", params={"key": key}).json()) == 2
    assert len(analysed.get("/api/progress/plays", params={"key": key, "replays": "all"}).json()) == 3


def test_analysed_progress_is_rated_like_the_overview(analysed, monkeypatch):
    """A period holding every analysed replay shows the Overview's skill scores (same replays, same level)."""
    monkeypatch.setattr("osu_coach.domain.progress.periods.FEW_PLAYS", 1)
    ws = workspace(analysed)
    save_settings({**load_settings(ws.cache_dir), "level_override": 5.0}, ws.cache_dir)  # gives the 3 plays scores
    prof = ws.profile()
    m = analysed.get("/api/progress").json()
    [row] = m["rows"]  # the fixture's plays are all in one month
    assert m["skill_reference_stars"] == pytest.approx(prof.levels.comfort_stars) == 5.0
    want = {k: v.score for k, v in prof.skill_ratings.items()}
    assert any(v is not None for v in want.values())
    assert {k: row["skills"][k] for k in want} == pytest.approx(want)
    saved = analysed.get("/api/progress", params={"replays": "all"}).json()  # the history keeps its own yardstick
    assert saved["skill_reference_stars"] != 5.0


def test_progress_without_an_analysis_shows_the_saved_history(analysed):
    ws = workspace(analysed)
    ws.set_plays([], [], "")
    m = analysed.get("/api/progress").json()
    assert m["replays"] == "all" and m["analysed_plays"] is None and sum(r["plays"] for r in m["rows"]) == 3


# ------------------------------------------------------------------ goals
def _measured_profile(analysed):
    """Give the small replay fixture measured ratings and one explicitly missing rating."""
    p = workspace(analysed).profile()
    p.skill_ratings = {
        skill: SkillRating(score, 12, Message("not_enough_data"))
        for skill, score in {
            "aim": 81,
            "flow_aim": 77,
            "speed": 68,
            "stamina": 88,
            "accuracy": 33,
            "sliders": 83,
            "reading": None,
            "consistency": 34,
        }.items()
    }


def test_goals_need_skill_scores(client):
    g = client.get("/api/goals").json()
    assert not g["has_profile"] and g["open"] == [] and g["skills"] == []
    deadline = (TODAY + dt.timedelta(days=7)).isoformat()
    r = client.post("/api/goals", json={"skill": "aim", "target": 60, "deadline": deadline})
    assert r.status_code == 409 and r.json()["code"] == "no_profile"
    assert client.post("/api/goals/plan").status_code == 409


def test_plan_add_and_remove_goals(analysed):
    assert analysed.post("/api/goals/plan").status_code == 409  # The small fixture has no measured ratings.
    _measured_profile(analysed)
    g = analysed.get("/api/goals").json()
    assert g["has_profile"] and g["skills"]
    overview = analysed.get("/api/profile/overview").json()
    measured = {s["key"]: s["score"] for s in overview["skills"] if s["score"] is not None}
    assert {s["key"]: s["score"] for s in g["skills"]} == measured
    assert [s["skill"] for s in g["suggested"]] == [
        k for k, score in sorted(measured.items(), key=lambda item: item[1]) if score <= 45
    ][:3]
    if not g["suggested"]:
        pytest.skip("no scored skills in the sample replays")
    suggested = g["suggested"]
    g = analysed.post("/api/goals/plan").json()
    assert [goal["skill"] for goal in g["open"]] == [s["skill"] for s in suggested]
    assert all(goal["score_source"] == "experimental" for goal in g["open"])
    assert all(s["skill"] not in {goal["skill"] for goal in g["open"]} for s in g["suggested"])
    for goal in g["open"]:
        assert goal["state"] in ("on track", "behind", "done", "no data") and goal["days_left"] == 28
        assert goal["current"] is not None and goal["target"] > goal["start"]
    saved = load_settings(workspace(analysed).cache_dir)["goals"]
    assert all({"id", "skill", "start", "target", "created", "deadline", "done"} <= set(x) for x in saved)
    # the saved daily scores are on the goals' rating scale (#34), so each goal has its history
    assert [h["goal_id"] for h in g["history"]] == [goal["id"] for goal in g["open"]]
    again = analysed.post("/api/goals/plan").json()  # no second goal for a skill that has one
    assert len(again["open"]) == len(g["open"])
    removed = analysed.delete(f"/api/goals/{g['open'][0]['id']}").json()
    assert len(removed["open"]) == len(g["open"]) - 1
    assert analysed.delete("/api/goals/nope").status_code == 404


def test_add_a_goal(analysed):
    _measured_profile(analysed)
    skill = analysed.get("/api/goals").json()["skills"][0]
    deadline = (TODAY + dt.timedelta(days=14)).isoformat()
    r = analysed.post("/api/goals", json={"skill": skill["key"], "target": 100, "deadline": deadline})
    assert r.status_code == 201
    goal = r.json()["open"][0]
    assert (
        goal["skill"] == skill["key"]
        and goal["target"] == 100
        and goal["start"] == pytest.approx(skill["score"], abs=0.05)
    )
    past = (TODAY - dt.timedelta(days=1)).isoformat()
    r = analysed.post("/api/goals", json={"skill": skill["key"], "target": 90, "deadline": past})
    assert r.status_code == 422 and r.json()["code"] == "deadline_past"
    assert (
        analysed.post("/api/goals", json={"skill": skill["key"], "target": 101, "deadline": deadline}).status_code
        == 422
    )


def test_a_reached_goal_is_marked_done(analysed):
    _measured_profile(analysed)
    skill = analysed.get("/api/goals").json()["skills"][0]
    ws = workspace(analysed)
    save_settings(
        {
            **load_settings(ws.cache_dir),
            "goals": [
                {
                    "id": "g1",
                    "skill": skill["key"],
                    "start": 1.0,
                    "target": 1.0,
                    "created": "2026-01-01",
                    "deadline": "2027-01-01",
                    "done": None,
                    "score_source": "experimental",
                }
            ],
        },
        ws.cache_dir,
    )
    g = analysed.get("/api/goals").json()
    assert g["open"] == [] and g["done"][0]["id"] == "g1" and g["done"][0]["state"] == "done"
    assert load_settings(ws.cache_dir)["goals"][0]["done"] == TODAY.isoformat()
    # and it can go, like an open one (#231)
    assert analysed.delete("/api/goals/g1").json()["done"] == []
    assert load_settings(ws.cache_dir)["goals"] == []


def test_old_lower_level_accuracy_goal_is_paused_and_new_goal_uses_new_scale(analysed):
    _measured_profile(analysed)
    ws = workspace(analysed)
    prof = ws.profile()
    ws._profile = dataclasses.replace(prof, levels=dataclasses.replace(prof.levels, comfort_stars=4.5))
    save_settings(
        {
            **load_settings(ws.cache_dir),
            "goals": [
                {
                    "id": "old-acc",
                    "skill": "accuracy",
                    "start": 0.0,
                    "target": 10.0,
                    "created": "2026-01-01",
                    "deadline": "2026-02-01",
                    "done": None,
                    "score_source": "experimental",
                }
            ],
        },
        ws.cache_dir,
    )
    old = analysed.get("/api/goals").json()["open"][0]
    assert old["state"] == "paused" and old["progress"] is None and old["current"] is None
    assert load_settings(ws.cache_dir)["goals"][0]["done"] is None
    deadline = (TODAY + dt.timedelta(days=14)).isoformat()
    response = analysed.post("/api/goals", json={"skill": "accuracy", "target": 60, "deadline": deadline})
    assert response.status_code == 201
    new = next(g for g in response.json()["open"] if g["id"] != "old-acc")
    assert new["state"] != "paused" and new["current"] == 33
    assert next(g for g in load_settings(ws.cache_dir)["goals"] if g["id"] == new["id"])["score_version"] == 2


def test_goals_of_the_previous_rating_scale_are_paused_not_measured(analysed):
    """Goals saved before 0.10 have no ``score_source``: their scores can't be compared with the Overview's (#70)."""
    _measured_profile(analysed)
    ws = workspace(analysed)
    weakest = min(analysed.get("/api/goals").json()["skills"], key=lambda s: s["score"])
    old = {"start": 1.0, "target": 2.0, "created": "2026-10-18", "deadline": "2027-01-01"}
    save_settings(
        {
            **load_settings(ws.cache_dir),
            "goals": [
                {"id": "old-open", "skill": weakest["key"], **old, "done": None},
                {"id": "old-done", "skill": "consistency", **old, "done": "2026-10-19"},
            ],
        },
        ws.cache_dir,
    )
    g = analysed.get("/api/goals").json()
    # an easy target on the old scale is not counted as reached with today's score
    [paused] = g["open"]
    assert paused["id"] == "old-open" and paused["state"] == "paused"
    assert paused["score_source"] == "legacy" and paused["progress"] is None and paused["current"] is None
    assert load_settings(ws.cache_dir)["goals"][0]["done"] is None
    assert g["behind"] == 0
    [done] = g["done"]
    assert done["id"] == "old-done" and done["state"] == "done" and done["current"] is None
    # its skill is free again for a goal on the current scale
    if weakest["score"] <= 45:
        assert weakest["key"] in [s["key"] for s in g["weak_without_goal"]]


def test_one_open_goal_per_skill_with_a_target_above_the_score(analysed):
    _measured_profile(analysed)
    first, second = analysed.get("/api/goals").json()["skills"][:2]
    deadline = (TODAY + dt.timedelta(days=14)).isoformat()
    assert (
        analysed.post("/api/goals", json={"skill": first["key"], "target": 100, "deadline": deadline}).status_code
        == 201
    )
    again = analysed.post("/api/goals", json={"skill": first["key"], "target": 100, "deadline": deadline})
    assert again.status_code == 409 and again.json()["code"] == "goal_exists"
    low = analysed.post(
        "/api/goals", json={"skill": second["key"], "target": max(1, second["score"]), "deadline": deadline}
    )
    assert low.status_code == 422 and low.json()["code"] == "target_reached"
    assert len(analysed.get("/api/goals").json()["open"]) == 1


def test_a_goal_shows_only_with_the_engine_it_was_set_with(analysed):
    _measured_profile(analysed)
    deadline = (TODAY + dt.timedelta(days=14)).isoformat()
    g = analysed.post("/api/goals", json={"skill": "speed", "target": 75, "deadline": deadline}).json()
    goal = g["open"][0]
    assert load_settings(workspace(analysed).cache_dir)["goals"][0]["engine"] == "comfort"
    # with Star-Scale IRT a score of 90 is on another scale: the goal is hidden, neither completed nor moved
    analysed.patch("/api/settings", json={"rating_engine": "irt"})
    p = workspace(analysed).profile()
    assert p.engine == "irt"
    p.skill_ratings = {**p.skill_ratings, "speed": SkillRating(90.0, 12, Message("irt_measured"), state="measured")}
    g = analysed.get("/api/goals").json()
    assert (g["open"], g["done"], g["history"]) == ([], [], [])
    assert load_settings(workspace(analysed).cache_dir)["goals"][0]["done"] is None
    # back with Comfort Score, it is there again
    analysed.patch("/api/settings", json={"rating_engine": "comfort"})
    g = analysed.get("/api/goals").json()
    assert goal["id"] in {x["id"] for x in g["open"] + g["done"]}


def test_an_at_least_score_neither_sets_nor_reaches_a_goal(analysed):
    analysed.patch("/api/settings", json={"rating_engine": "irt"})
    p = workspace(analysed).profile()
    p.skill_ratings = {
        **p.skill_ratings,
        "sliders": SkillRating(93.0, 12, Message("irt_untested"), at_least=93.0, state="untested"),
    }
    g = analysed.get("/api/goals").json()
    assert "sliders" not in {s["key"] for s in g["skills"]}
    deadline = (TODAY + dt.timedelta(days=14)).isoformat()
    r = analysed.post("/api/goals", json={"skill": "sliders", "target": 95, "deadline": deadline})
    assert r.status_code == 422 and r.json()["code"] == "skill_without_score"


def _star_levels(analysed):
    """Star Levels, with skills measured in stars (consistency is a score there too)."""
    analysed.patch("/api/settings", json={"rating_engine": "irt"})
    p = workspace(analysed).profile()
    assert p.engine == "irt"

    def rating(stars, score):
        return SkillRating(score, 12, Message("irt_measured"), state="measured", stars=stars, measured=stars)

    p.skill_ratings = {
        **p.skill_ratings,
        "aim": rating(7.1, 62.0),
        "speed": rating(6.8, 41.0),
        "stamina": rating(6.5, 38.0),
        "sliders": SkillRating(93.0, 12, Message("irt_untested"), at_least=93.0, state="untested", stars=9.1),
        "consistency": SkillRating(34.0, 20, Message("irt_measured")),
    }
    return p


def test_star_levels_goals_are_in_stars(analysed):
    _star_levels(analysed)
    g = analysed.get("/api/goals").json()
    skills = {s["key"]: s for s in g["skills"]}
    assert (skills["speed"]["value"], skills["speed"]["unit"], skills["speed"]["score"]) == (6.8, "stars", 41.0)
    assert (skills["consistency"]["value"], skills["consistency"]["unit"]) == (34.0, "score")
    assert "sliders" not in skills  # a lower bound sets no goal
    # the plan: the weak ones by score, each half a star higher (a score: 10 points)
    suggested = {s["skill"]: s for s in g["suggested"]}
    assert (suggested["stamina"]["current"], suggested["stamina"]["target"], suggested["stamina"]["unit"]) == (
        6.5,
        7.0,
        "stars",
    )
    assert (suggested["consistency"]["target"], suggested["consistency"]["unit"]) == (44.0, "score")
    deadline = (TODAY + dt.timedelta(days=14)).isoformat()
    r = analysed.post("/api/goals", json={"skill": "speed", "target": 7.3, "deadline": deadline})
    assert r.status_code == 201
    [goal] = r.json()["open"]
    assert (goal["start"], goal["target"], goal["current"], goal["unit"]) == (6.8, 7.3, 6.8, "stars")
    assert goal["state"] in ("on track", "behind") and goal["left"] == pytest.approx(0.5)
    assert load_settings(workspace(analysed).cache_dir)["goals"][0]["unit"] == "stars"
    [history] = r.json()["history"]
    assert history["unit"] == "stars" and history["points"] == [{"day": TODAY.isoformat(), "score": 6.8}]
    assert [p["score"] for p in history["target"]] == [6.8, 7.3]
    low = analysed.post("/api/goals", json={"skill": "aim", "target": 7.0, "deadline": deadline})
    assert low.status_code == 422 and low.json()["code"] == "target_reached" and "7.10★" in low.json()["detail"]
    high = analysed.post("/api/goals", json={"skill": "aim", "target": 75, "deadline": deadline})
    assert high.status_code == 422 and high.json()["code"] == "target_out_of_range"


def test_a_star_goal_is_reached_by_the_star_level(analysed):
    p = _star_levels(analysed)
    deadline = (TODAY + dt.timedelta(days=14)).isoformat()
    analysed.post("/api/goals", json={"skill": "speed", "target": 7.0, "deadline": deadline})
    speed = p.skill_ratings["speed"]
    p.skill_ratings = {**p.skill_ratings, "speed": dataclasses.replace(speed, stars=7.02, measured=7.02)}
    g = analysed.get("/api/goals").json()
    assert g["open"] == [] and g["done"][0]["state"] == "done" and g["done"][0]["unit"] == "stars"


def test_another_engines_goal_is_hidden_and_one_in_another_unit_paused(analysed):
    _star_levels(analysed)
    ws = workspace(analysed)
    common = {"created": "2026-06-01", "deadline": "2026-07-01", "done": None, "score_source": "experimental"}
    save_settings(
        {
            **load_settings(ws.cache_dir),
            "goals": [
                # set with Comfort Score: its 0-100 score isn't comparable with Star Levels
                {"id": "comfort", "skill": "stamina", "start": 40.0, "target": 50.0, "engine": "comfort", **common},
                # set with Star Levels before its goals were in stars: a score where the skill is now in stars
                {"id": "irt-score", "skill": "speed", "start": 40.0, "target": 50.0, "engine": "irt", **common},
            ],
        },
        ws.cache_dir,
    )
    g = analysed.get("/api/goals").json()
    [irt_score] = g["open"]  # the Comfort Score goal isn't listed with Star Levels
    assert irt_score["id"] == "irt-score" and irt_score["state"] == "paused" and irt_score["paused_reason"] == "unit"
    assert g["history"] == []  # neither is followed with Star Levels
    # neither blocks a goal in stars for its skill, and the hidden one is kept
    deadline = (TODAY + dt.timedelta(days=14)).isoformat()
    assert analysed.post("/api/goals", json={"skill": "speed", "target": 7.2, "deadline": deadline}).status_code == 201
    r = analysed.post("/api/goals", json={"skill": "stamina", "target": 7.0, "deadline": deadline})
    assert r.status_code == 201 and "comfort" not in {x["id"] for x in r.json()["open"]}
    assert "comfort" in {x["id"] for x in load_settings(ws.cache_dir)["goals"]}


def test_star_levels_by_period_and_a_star_goals_daily_line(analysed):
    """Star Levels: Progress charts the periods' star levels, and a goal in stars follows the saved rolling days."""
    days = [r["key"] for r in analysed.get("/api/progress", params={"period": "day"}).json()["rows"]]
    conn = progress.connect(workspace(analysed).cache_dir)
    with conn:  # what the analysis saves with five plays or more (the three here are too few)
        conn.executemany(
            "INSERT INTO month_metrics VALUES ('Mot1one', 'lazer', ?, ?, ?, 4, '')",
            [("2026-09", "stars_aim", 6.4), ("2026-09", "stars_aim_low", 6.1), ("2026-09", "stars_aim_high", 6.7)]
            + [(f"rolling:{day}", "stars_speed", 6.5 + i / 10) for i, day in enumerate(days)],
        )
    assert analysed.get("/api/progress").json()["unit"] == "score"
    _star_levels(analysed)
    m = analysed.get("/api/progress").json()
    assert m["unit"] == "stars"
    assert m["rows"][-1]["star_levels"]["aim"] == {"stars": 6.4, "low": 6.1, "high": 6.7}
    deadline = (TODAY + dt.timedelta(days=14)).isoformat()
    r = analysed.post("/api/goals", json={"skill": "speed", "target": 7.3, "deadline": deadline})
    [history] = r.json()["history"]
    assert [(p["day"], p["score"]) for p in history["points"]] == [
        (day, pytest.approx(6.5 + i / 10)) for i, day in enumerate(days)
    ]
