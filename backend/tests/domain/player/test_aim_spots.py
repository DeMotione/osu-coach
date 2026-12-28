"""The hot spots of the Aim page's map: a spot is hot when it is missed clearly and surely more than the average."""

import math

import numpy as np
import pytest

from osu_coach.domain.player.measures.aim_spots import RATIO_FULL, hot_spots


def _field(n, seed):
    rng = np.random.default_rng(seed)
    return rng, rng.uniform(0, 512, n), rng.uniform(0, 384, n)


def test_the_average_is_the_weighted_miss_rate():
    s = hot_spots([10, 20, 30, 40], [10, 10, 10, 10], [1, 1, 2, 0], [True, False, True, True])
    assert s.average == pytest.approx(3 / 4)
    assert len(s.heat) == len(s.ratio) == len(s.z) == 3


def test_misses_at_the_usual_rate_have_no_heat_however_many_notes():
    rng, x, y = _field(120_000, 1)
    s = hot_spots(x, y, np.ones(len(x)), rng.uniform(size=len(x)) < 0.06)
    assert not (s.heat > 0).any()
    assert np.median(s.ratio) == pytest.approx(1, abs=0.1)


def test_a_spot_missed_three_times_as_often_is_hot_and_the_rest_is_not():
    rng, x, y = _field(40_000, 2)
    weak = (x > 384) & (y > 288)
    missed = rng.uniform(size=len(x)) < np.where(weak, 0.18, 0.06)
    s = hot_spots(x, y, np.ones(len(x)), missed)
    inside = weak[missed]
    far = ((x < 256) | (y < 192))[missed]
    assert s.heat[inside].mean() > 0.5
    assert np.median(s.ratio[inside]) == pytest.approx(RATIO_FULL * 0.06 / s.average, rel=0.35)
    assert (s.heat[far] == 0).mean() > 0.98


def test_a_few_lone_misses_are_not_a_spot():
    rng, x, y = _field(20_000, 3)
    missed = rng.uniform(size=len(x)) < 0.02
    x, y, missed = np.r_[x, 100.0, 101.0], np.r_[y, 50.0, 52.0], np.r_[missed, True, True]  # two more misses at a spot
    s = hot_spots(x, y, np.ones(len(x)), missed)
    assert s.heat[-2:].max() < 0.2


def test_notes_of_weight_zero_dont_count():
    rng, x, y = _field(30_000, 4)
    missed = rng.uniform(size=len(x)) < 0.05
    # a play of weight 0 missing everything in the top-left corner
    hard_x, hard_y = rng.uniform(0, 128, 2000), rng.uniform(0, 96, 2000)
    s = hot_spots(
        np.r_[x, hard_x], np.r_[y, hard_y], np.r_[np.ones(len(x)), np.zeros(2000)], np.r_[missed, np.ones(2000, bool)]
    )
    assert s.average == pytest.approx(missed.mean())
    assert s.heat[: missed.sum()].max() < 0.2


def test_without_notes_or_misses_there_is_nothing_to_show():
    assert math.isnan(hot_spots([], [], [], []).average)
    s = hot_spots([1, 2], [1, 2], [1, 1], [False, False])
    assert s.average == 0 and len(s.heat) == 0
