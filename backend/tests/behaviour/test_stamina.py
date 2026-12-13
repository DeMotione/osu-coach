"""A handful of long streams is enough to tell where your stamina gives in, and steady streams aren't called tired
(#191)."""

import dataclasses

import numpy as np
import pandas as pd
import pytest

from osu_coach.domain.player import build_profile
from osu_coach.domain.player.engines.base import ENGINES
from osu_coach.domain.player.engines.registry import make_engine
from osu_coach.infra.library import analyze_files
from tests.conftest import sample_paths
from tests.domain.player.helpers import stream_fall_behind
from tests.features.dashboard.test_routes import _with_profile


def _streams(n_runs, length, drift_per_note, seed=1):
    """Streams at 200 BPM whose timing spreads 12 ms, more by ``drift_per_note`` a note from note 16 on."""
    rng = np.random.default_rng(seed)
    rows = [
        {
            "run_len": length,
            "run_pos": pos,
            "run_id": run,
            "replay_key": f"r{run}",
            "head_hit": True,
            "err_real": rng.normal(0, 12.0 + drift_per_note * max(0, pos + 1 - 16)),
            "stream_bpm": 200.0,
            "played": True,
            "kind": "circle",
        }
        for run in range(n_runs)
        for pos in range(length)
    ]
    return pd.DataFrame(rows)


def test_seven_long_streams_whose_timing_scatters_show_where_stamina_gives_in():
    fb = stream_fall_behind(_streams(7, 48, 0.8), raw=True)
    assert fb.start_note is not None and 12 <= fb.start_note <= 24
    assert fb.practice_notes[0] == fb.start_note  # practise from where it gives in


def test_seven_steady_long_streams_are_not_called_tired():
    fb = stream_fall_behind(_streams(7, 48, 0.0), raw=True)
    assert fb.start_note is None and fb.comfort_notes == 48


@pytest.mark.usefixtures("_isolated")
@pytest.mark.parametrize("engine", ENGINES)
@pytest.mark.parametrize("drift", [0.0, 0.8], ids=["steady", "tiring"])
def test_both_engines_suggest_maps_of_the_stream_lengths_to_practise(client, monkeypatch, engine, drift):
    """With either rating engine, and with or without a stamina rating, "Stream lengths to practise" lists maps."""
    names = ["circlecore__legit__legit-12.osr", "osrparse__resources__replay.osr"]
    p = build_profile([analyze_files(*sample_paths(n)) for n in names], engine=make_engine(engine))
    fb = stream_fall_behind(_streams(7, 48, drift), raw=True)
    _with_profile(client, monkeypatch, dataclasses.replace(p, fall_behind=fb))

    f = client.get("/api/profile/tapping").json()["fall_behind"]

    assert (f["start_note"] is not None) == (drift > 0)  # the same verdict whichever engine rates the skills
    lo, hi = f["practice_notes"]
    assert f["practice_maps"]["maps"] and f["comfortable_maps"]["maps"]
    assert (f["practice_maps"]["min_notes"], f["practice_maps"]["max_notes"]) == (lo, hi)
