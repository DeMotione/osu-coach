"""The Aim page's heat map shows where on the tablet a player misses: their misses or, as they choose, the slider ends
they miss, in the replays of the days they pick; the spots they miss more are hotter (#199)."""

import numpy as np
import pandas as pd
import pytest

from osu_coach.features.dashboard.charts import aim_heat

pytestmark = pytest.mark.usefixtures("_isolated")


def test_misses_and_missed_slider_ends_are_two_maps_and_the_days_picked_limit_the_replays(analysed):
    misses = analysed.get("/api/profile/aim-heat", params={"kind": "misses"}).json()
    ends = analysed.get("/api/profile/aim-heat", params={"kind": "slider_ends"}).json()
    # the misses count every note; the slider ends only the ends of sliders, a map of their own
    assert (misses["kind"], ends["kind"]) == ("misses", "slider_ends")
    assert misses["notes"] > ends["notes"] > 0
    newest = max(r["played_at"] for r in analysed.get("/api/profile/replays").json())
    picked = analysed.get("/api/profile/aim-heat", params={"kind": "misses", "since": newest}).json()
    assert picked["plays"] == 1 < misses["plays"]
    assert picked["notes"] < misses["notes"]


def _play(x, y, missed):
    return pd.DataFrame({"x": x, "y": y, "kind": "circle", "played": True, "head_hit": ~missed, "replay_key": "a"})


def test_a_part_of_the_playfield_missed_more_is_hotter_than_the_rest():
    rng = np.random.default_rng(11)
    n = 8000
    x, y = rng.uniform(0, 512, n), rng.uniform(0, 384, n)
    left = x < 128  # a quarter of the playfield, missed four times as often
    rate = np.array(aim_heat(_play(x, y, rng.uniform(size=n) < np.where(left, 0.12, 0.03)), "misses")["rate"], float)
    assert np.nanmean(rate[:, :6]) > 2 * np.nanmean(rate[:, 12:])


def test_a_spot_is_hot_because_more_of_its_notes_are_missed_not_because_it_has_more_notes():
    rng = np.random.default_rng(12)
    n = 8000
    x, y = rng.uniform(0, 512, n), rng.uniform(0, 384, n)
    # many more notes on the right half, missed as often as the rest: no hotter
    x = np.where(rng.uniform(size=n) < 0.5, rng.uniform(256, 512, n), x)
    rate = np.array(aim_heat(_play(x, y, rng.uniform(size=n) < 0.05), "misses")["rate"], float)
    assert np.nanmean(rate[:, 16:]) == pytest.approx(np.nanmean(rate[:, :16]), rel=0.3)
