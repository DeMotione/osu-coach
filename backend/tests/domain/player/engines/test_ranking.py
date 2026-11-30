"""Strengths and weaknesses: the same from every engine's ratings."""

from osu_coach.domain.player.engines.ranking import strengths_and_weaknesses
from osu_coach.domain.player.messages import Message
from osu_coach.domain.player.records import SkillRating


def row(score: float, at_least: float | None = None) -> SkillRating:
    return SkillRating(score=score, maps=10, reason=Message("irt_measured"), at_least=at_least)


def test_a_lower_bound_is_never_a_weakness():
    rows = {"aim": row(70), "speed": row(30, at_least=30), "reading": row(40), "sliders": row(92, at_least=92)}
    assert strengths_and_weaknesses(rows) == (["sliders", "aim"], ["reading"])
    # with none low enough, the lowest measured one is still the thing to work on
    rows = {"aim": row(70), "speed": row(48, at_least=48), "reading": row(60)}
    assert strengths_and_weaknesses(rows) == (["aim", "reading"], ["reading"])
