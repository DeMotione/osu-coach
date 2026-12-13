"""A few long streams are enough for "Stream lengths to practise" to say how long you can stream and what to play
(#158)."""

import dataclasses

import pytest

from osu_coach.domain.player.messages import Message
from osu_coach.domain.player.records import SkillRating
from tests.domain.player.helpers import stream_fall_behind
from tests.features.dashboard.test_routes import _long_streams, _with_profile, small_profile  # noqa: F401

pytestmark = pytest.mark.usefixtures("_isolated")


def test_a_few_long_streams_still_get_a_stream_length_and_maps_to_practise(client, monkeypatch, small_profile):  # noqa: F811
    # 7 streams of 25 notes: too few to say note by note where stamina gives in, enough for the chart
    fb = stream_fall_behind(_long_streams(7, 25, lambda pos: 10.0), raw=True)
    ratings = {**small_profile.skill_ratings, "stamina": SkillRating(70, 0, Message("stamina_mean"))}
    _with_profile(client, monkeypatch, dataclasses.replace(small_profile, fall_behind=fb, skill_ratings=ratings))

    f = client.get("/api/profile/tapping").json()["fall_behind"]

    assert f["available"]  # the chart is shown ...
    lo, hi = f["practice_notes"]  # ... and so is a length to practise, from the comfortable one on
    assert 16 <= f["comfort_notes"] <= 25 and lo == f["comfort_notes"] and hi > lo
    assert f["comfortable_maps"] is not None and f["practice_maps"] is not None
    assert f["practice_maps"]["min_notes"] == lo and f["practice_maps"]["max_notes"] == hi
