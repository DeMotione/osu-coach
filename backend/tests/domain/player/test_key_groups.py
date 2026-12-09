"""Key presses on bursts and streams are counted apart from the rest (#156)."""

import math

import numpy as np
import pytest

from osu_coach.domain.player.measures.tapping import PressSummary, press_metrics


def summary(keys: dict[str, int], run_keys: dict[str, int], run_ms: float, other_ms: float) -> PressSummary:
    presses = sum(keys.values())
    in_run = sum(run_keys.values())
    return PressSummary(
        presses=presses,
        keys=keys,
        run_keys=run_keys,
        in_run=in_run,
        in_run_alternated=in_run,
        singles=0,
        singles_alternated=0,
        overlaps=0,
        chatter=0,
        extra=0,
        played=presses,
        durations=np.r_[np.full(in_run, run_ms), np.full(presses - in_run, other_ms)],
        run_durations=np.full(in_run, run_ms),
        other_durations=np.full(presses - in_run, other_ms),
        run_holds=np.full(in_run, 0.5),
    )


def test_a_single_tapper_who_alternates_streams_is_even_in_streams_only():
    # 600 single-tapped notes on the left key, 400 stream notes alternated
    m = press_metrics([(summary({"K1": 800, "K2": 200}, {"K1": 200, "K2": 200}, 50, 90), 1.0)])
    assert m["key_share_streams"] == {"K1": 0.5, "K2": 0.5}
    assert m["key_share_other"] == {"K1": 1.0}
    assert (m["presses_streams"], m["presses_other"]) == (400, 600)
    assert (m["press_ms_streams"], m["press_ms_other"]) == (50, 90)
    assert m["key_share"] == {"K1": 0.8, "K2": 0.2}  # all presses, as before


def test_the_groups_add_the_plays_up_by_their_weights():
    a = summary({"K1": 100, "K2": 100}, {"K1": 50, "K2": 50}, 40, 80)
    b = summary({"K1": 100}, {}, 0, 120)
    m = press_metrics([(a, 1.0), (b, 3.0)])
    assert m["key_share_streams"] == {"K1": 0.5, "K2": 0.5}
    assert m["key_share_other"] == pytest.approx({"K1": 350 / 400, "K2": 50 / 400})
    assert (m["presses_streams"], m["presses_other"]) == (100, 200)


def test_no_streams_no_stream_group():
    m = press_metrics([(summary({"K1": 50, "K2": 10}, {}, 0, 70), 1.0)])
    assert m["key_share_streams"] == {}
    assert m["presses_streams"] == 0
    assert math.isnan(m["press_ms_streams"])
    assert m["press_ms_other"] == 70
