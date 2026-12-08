"""Star Levels: a skill's playlist is made around the comfort level moved toward the skill's own star level, as far as
the skill is likely at least at and half a star at most (decision 28), not around the comfort level moved by κ."""

from types import SimpleNamespace

import pytest

from osu_coach.common.errors import Invalid
from osu_coach.domain.player.engines.irt.engine import adapter
from osu_coach.domain.player.messages import Message
from osu_coach.domain.player.records import SkillRating
from osu_coach.features.maps.service import _options, skill_levels

LEVEL = 6.4


def rating(measured: float | None, low: float | None, state: str = "measured") -> SkillRating:
    score = adapter(measured, LEVEL) if measured is not None else None
    return SkillRating(
        score=score, maps=10, reason=Message("irt_measured"), measured=measured, stars_low=low, state=state
    )


def profile(engine: str = "irt"):
    skills = {
        "aim": rating(7.1, 7.0),  # likely at least 0.6★ above the comfort level: half a star at most
        "speed": rating(6.8, 6.1, "provisional"),  # likely at least 6.1★: that, though it is likely higher
        "accuracy": rating(6.6, 6.5),
        "reading": rating(8.0, 8.0, "untested"),  # a lower bound: what it is at least
        "consistency": SkillRating(score=34.0, maps=20, reason=Message("irt_measured")),  # not on the star scale
    }
    return SimpleNamespace(
        engine=engine,
        skill_ratings=skills,
        weaknesses=[],
        levels=SimpleNamespace(comfort_stars=LEVEL, level_stars=LEVEL),
    )


def test_playlists_are_made_around_the_comfort_level_moved_toward_the_skills_own():
    levels = skill_levels(profile(), LEVEL)
    assert levels == pytest.approx({"aim": 6.9, "speed": 6.1, "accuracy": 6.5, "reading": 6.9})
    assert skill_levels(profile("comfort"), LEVEL) == {} and skill_levels(None, LEVEL) == {}


def test_a_playlist_is_made_around_its_skills_level():
    target, _, abilities, theta, source, kappa = _options(profile(), "aim", "aim,consistency", None, None, 0.8, 0.3)
    assert (target, kappa) == ("aim", 0.0) and theta == pytest.approx(6.9)
    assert abilities["aim"] == pytest.approx(adapter(7.1, theta)) and abilities["consistency"] == 34.0
    assert source == "Comfort level moved toward your Jumps level"


def test_every_rated_skill_is_assessed_unless_others_are_chosen():
    # the untested one by its lower bound: a map isn't asked of a skill beyond what the player has; accuracy and
    # reading never are (the AR range takes reading's place), asked for or not, unless they are the target
    target, checked, abilities, *_ = _options(profile(), "speed", None, None, None, 0.5, 0.3)
    assert checked == ("speed", "aim") and set(abilities) >= {"accuracy", "reading", "consistency"}
    assert _options(profile(), "speed", "speed,aim", None, None, 0.5, 0.3)[1] == ("speed", "aim")
    assert _options(profile(), "speed", "speed,aim,accuracy,reading", None, None, 0.5, 0.3)[1] == ("speed", "aim")
    assert _options(profile(), "reading", None, None, None, 0.5, 0.3)[1][0] == "reading"


def test_without_a_level_the_comfort_level_and_kappa_stay():
    _, _, abilities, theta, _, kappa = _options(profile(), "stamina", None, None, None, 0.8, 0.3)  # not rated
    assert (theta, kappa) == (LEVEL, 0.8)
    assert abilities["aim"] == pytest.approx(adapter(7.1, LEVEL))
    _, _, _, theta, source, kappa = _options(profile(), "aim", None, None, 5.0, 0.8, 0.3)  # comfort given by hand
    assert (theta, source, kappa) == (5.0, "Manual", 0.8)
    _, _, _, theta, _, kappa = _options(profile("comfort"), "aim", None, None, None, 0.8, 0.3)
    assert (theta, kappa) == (LEVEL, 0.8)
    _, _, _, theta, _, _ = _options(profile(), "aim", None, None, None, 0.8, 0.3, around_skill=False)
    assert theta == LEVEL


def test_star_levels_make_no_consistency_playlist():
    # it isn't on the star scale, so it has no level to make one around (#166): the playlist opens on its default
    target, checked, *_ = _options(profile(), "consistency", "consistency,aim", None, None, 0.5, 0.3)
    assert target == "aim" and checked[0] == "aim"
    assert _options(profile("comfort"), "consistency", None, None, None, 0.5, 0.3)[0] == "consistency"


def test_star_levels_leave_manual_ratings_out():
    # a skill is a star level there, not a score to try another value of (#126); still checked as sent
    _, _, abilities, theta, _, _ = _options(
        profile(), "speed", "speed,consistency", '{"speed": 60, "consistency": 90}', None, 0.5, 0.3
    )
    assert theta == pytest.approx(6.1)
    assert abilities["speed"] == pytest.approx(adapter(6.8, theta)) and abilities["consistency"] == 34.0
    with pytest.raises(Invalid):
        _options(profile(), "speed", None, '{"speed": 160}', None, 0.5, 0.3)


def test_comfort_score_takes_manual_ratings():
    _, _, abilities, _, _, _ = _options(profile("comfort"), "speed", None, '{"speed": 60}', None, 0.5, 0.3)
    assert abilities["speed"] == 60
