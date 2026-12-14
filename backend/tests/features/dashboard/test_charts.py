"""Chart aggregations of a profile (insights.py) on real replays and on hand-made data."""

import math

import numpy as np
import pandas as pd
import pytest

from osu_coach.common import frames
from osu_coach.common.clicks import CLICK_RANGE, CLICKS_DRAWN, click_points, click_sample
from osu_coach.domain.player import build_profile
from osu_coach.features.check.report import play_timing
from osu_coach.features.dashboard import charts as insights
from osu_coach.infra.library import analyze_files
from tests.conftest import replay_and_map

NAMES = [
    "circlecore__legit__legit-12.osr",
    "osrparse__resources__replay.osr",
    "mot1one__lazer_nm.osr",
    "mot1one__lazer_dthd_spinner.osr",
]


@pytest.fixture(scope="module")
def analyses():
    return [analyze_files(*replay_and_map(n)[:2]) for n in NAMES]


@pytest.fixture(scope="module")
def prof(analyses):
    return build_profile(analyses)


def test_aim_heat_is_a_share_missed_on_a_fine_grid_and_leaves_thin_spots_empty(prof):
    O = frames.objects(prof)
    h = insights.aim_heat(O, "misses")
    assert len(h["rate"]) == insights.HEAT_ROWS and all(len(row) == insights.HEAT_COLS for row in h["rate"])
    rate = np.array(h["rate"], float)
    filled = rate[~np.isnan(rate)]
    assert len(filled) and ((filled >= 0) & (filled <= 1)).all()
    assert np.isnan(rate).any()  # the corners of the playfield have no notes
    played = insights.played(prof)
    assert h["notes"] == len(played) and h["misses"] == int((~played["head_hit"]).sum())
    assert h["plays"] == len(NAMES)
    assert h["average"] == pytest.approx(
        insights.weights(played[~played["head_hit"]]).sum() / insights.weights(played).sum()
    )


def test_aim_heat_of_slider_ends_counts_the_ends_of_the_sliders_whose_head_was_hit(prof):
    O = frames.objects(prof)
    h = insights.aim_heat(O, "slider_ends")
    played = insights.played(prof)
    sliders = played[(played["kind"] == "slider") & played["head_hit"]]
    assert h["notes"] == len(sliders) and h["misses"] == int(sliders["end_missed"].sum()) > 0


def test_a_spot_missed_more_than_the_rest_is_hotter():
    rng = np.random.default_rng(3)
    n = 6000
    x, y = rng.uniform(0, 512, n), rng.uniform(0, 384, n)
    weak = (x > 384) & (y > 288)  # the bottom-right corner
    missed = rng.uniform(size=n) < np.where(weak, 0.3, 0.03)
    O = pd.DataFrame({"x": x, "y": y, "kind": "circle", "played": True, "head_hit": ~missed, "replay_key": "a"})
    rate = np.array(insights.aim_heat(O, "misses")["rate"], float)
    corner = np.nanmean(rate[-5:, -7:])
    rest = np.nanmean(rate[:12, :16])
    assert corner > 4 * rest


def test_a_few_notes_missed_alone_are_pulled_towards_the_average():
    rng = np.random.default_rng(5)
    n = 6000
    x, y = rng.uniform(128, 512, n), rng.uniform(0, 384, n)
    missed = rng.uniform(size=n) < 0.03
    # 60 notes on one spot near the top-left corner, far from the rest, every one missed: a raw share of 100 %
    x, y, missed = np.r_[x, np.full(60, 24.0)], np.r_[y, np.full(60, 24.0)], np.r_[missed, np.ones(60, bool)]
    O = pd.DataFrame({"x": x, "y": y, "kind": "circle", "played": True, "head_hit": ~missed, "replay_key": "a"})
    h = insights.aim_heat(O, "misses")
    spot = np.array(h["rate"], float)[1, 1]
    assert h["average"] < spot < 0.9


def test_timing_histogram_shares_and_bins(prof):
    h = insights.timing_histogram(prof)
    assert len(h["centers"]) == 2 * insights.TIMING_RANGE_MS // insights.TIMING_BIN_MS
    assert all(len(h["counts"][r]) == len(h["centers"]) for r in (300, 100, 50))
    assert sum(h["shares"].values()) == pytest.approx(1.0)
    assert h["shares"][300] > h["shares"][100] > h["shares"][50]
    assert sum(sum(c) for c in h["counts"].values()) == pytest.approx(h["total"], rel=1e-6)
    assert -20 < h["mean"] < 20


def test_click_sample_keeps_the_real_miss_share():
    rng = np.random.default_rng(1)
    n = 20000
    C = pd.DataFrame(
        {"x": rng.normal(0, 0.5, n), "y": rng.normal(0, 0.5, n), "radius": 36.0, "hit": rng.random(n) > 0.1, "w": 1.0}
    )
    drawn = click_sample(C, n=4000)
    assert len(drawn) <= 4000
    assert (drawn["x"].abs() < CLICK_RANGE).all() and (drawn["y"].abs() < CLICK_RANGE).all()
    assert (~drawn["hit"]).mean() == pytest.approx((~C["hit"]).mean(), abs=0.02)
    # the same seed gives the same picture (the page doesn't flicker between requests)
    assert drawn.index.equals(click_sample(C, n=4000).index)


def test_click_sample_draws_plays_far_from_the_level_less_often():
    n = 10000
    C = pd.DataFrame({"x": 0.0, "y": 0.0, "radius": 36.0, "hit": True, "w": np.r_[np.ones(n), np.full(n, 0.05)]})
    drawn = click_sample(C, n=2000)
    assert (drawn.index < n).mean() > 0.8


def test_click_sample_on_real_clicks(prof):
    C = click_points(frames.objects(prof), "screen")
    drawn = click_sample(C)
    assert 0 < len(drawn) <= CLICKS_DRAWN


def test_stream_time_series_offers_bands_with_enough_notes(prof):
    st = insights.stream_time_series(prof)
    assert st is not None and st["band_width"] == insights.STREAM_BAND
    S = insights.stream_notes(prof)
    counts = S["band"].value_counts()
    assert st["bands"] == sorted(int(b) for b in counts.index if counts[b] >= insights.STREAM_BAND_MIN)
    for along in ("map", "session"):
        lines = st["series"][along]["lines"]
        assert set(lines) == {"overall"} | {str(b) for b in st["bands"]}
        overall = lines["overall"]
        assert (overall["n"] >= insights.STREAM_BIN_MIN).all()
        assert ((overall["miss_rate"] >= 0) & (overall["miss_rate"] <= 100)).all()


def test_stream_bins_take_each_plays_own_average_out_of_the_ur():
    # two plays with the same spread but opposite average timing: pooled together they'd look sloppy
    rows = []
    for key, bias in (("a", -20.0), ("b", 20.0)):
        err = np.tile([-5.0, 5.0], 50) + bias
        rows += [{"replay_key": key, "map_min": 0.1, "err_real": e, "head_hit": True, "w": 1.0} for e in err]
    B = insights.stream_bins(pd.DataFrame(rows), "map_min", 0.5)
    assert len(B) == 1 and B["ur"].iloc[0] == pytest.approx(50.0) and B["miss_rate"].iloc[0] == 0


def test_stream_time_series_needs_streams():
    empty = build_profile([analyze_files(*replay_and_map("circlecore__legit__legit_snaps-22.osr")[:2])])
    st = insights.stream_time_series(empty)
    assert st is None or st["notes"] >= insights.STREAM_MIN_NOTES


def test_fall_behind_by_speed_finds_where_stamina_gives_in():
    cb = pd.DataFrame(
        {"group": ["180–209 BPM"] * 3 + ["210–239 BPM"] * 3, "pos": [1, 5, 9] * 2, "rel_err": [10, 11, 12, 10, 20, 30]}
    )
    r = insights.fall_behind_by_speed(cb)
    assert r["worst"] == "210–239 BPM"
    assert {g["group"]: g["rise"] for g in r["groups"]} == {"180–209 BPM": 2, "210–239 BPM": 20}
    flat = cb.assign(rel_err=10)
    assert insights.fall_behind_by_speed(flat)["worst"] is None  # nothing rises more than 3 points
    assert insights.fall_behind_by_speed(None) == {"groups": [], "worst": None}


def test_sliders_are_counted_by_whole_steps_of_length_and_speed():
    """Every slider in one step, the longest and the fastest in the last one; a slider is missed at the head or
    broken later, never both (#142)."""
    S = pd.DataFrame(
        {
            "len_d": [0.99, 1.0, 1.4, 6.5, 8.0, 31.0, np.nan],
            "speed_d": [0.2, 13.0, 13.9, 4.0, 16.0, 69.0, 5.0],
            "head_hit": [True, False, True, True, True, False, False],
            "broke": [False, True, True, False, True, False, False],
        }
    )
    cells = {
        (r["length"], r["speed"]): (r["n"], r["head"], r["broke"]) for r in insights.slider_cells(S).to_dict("records")
    }
    assert cells == {(0, 0): (1, 0, 0), (1, 13): (2, 1, 1), (6, 4): (1, 0, 0), (8, 16): (2, 1, 1)}


def test_slider_misses_count_every_slider(prof):
    cells = insights.slider_misses(prof)
    P = insights.played(prof)
    assert cells["n"].sum() == ((P["kind"] == "slider") & P["slider_len"].notna()).sum()
    assert ((cells["head"] + cells["broke"]) <= cells["n"]).all()
    assert cells["length"].between(0, insights.SLIDER_LEN_TOP).all()
    assert cells["speed"].between(0, insights.SLIDER_SPEED_TOP).all()


def test_hits_by_ar_rows_add_up(prof):
    R = insights.hits_by_ar(prof)
    assert len(R) and (R["n"] >= insights.AR_BIN_MIN).all()
    assert np.allclose(R[["300", "100", "50", "miss"]].sum(axis=1), 100)
    assert list(R["ar"]) == sorted(R["ar"]) and all(ar * 2 == int(ar * 2) for ar in R["ar"])


def test_play_timing(analyses):
    t = play_timing(analyses[0])
    n = len(t["time"])
    assert n > 100 and len(t["error"]) == len(t["result"]) == len(t["trend"]) == n
    assert set(t["result"]) <= {300, 100, 50}
    od = analyses[0].meta.od
    assert t["window_300"] == pytest.approx(80 - 6 * od)
    assert t["top"] > 0 and t["length_ms"] >= max(t["time"])
    assert not math.isnan(np.nanmean(t["trend"]))


def test_notes_of_plays_by_stars_and_date(prof):
    R = frames.replays(prof)
    stars = pd.to_numeric(R["stars"], errors="coerce")
    dates = pd.to_datetime(R["date"], utc=True)
    every = insights.notes_of_plays(prof)
    assert len(every) == len(prof.notes)
    top = R.loc[stars.idxmax(), "key"]
    assert set(insights.notes_of_plays(prof, (float(stars.max()), None))["replay_key"]) == {top}
    assert insights.notes_of_plays(prof, (None, float(stars.min()) - 0.1)).empty
    first, last = dates.min(), dates.max()
    newest = set(R.loc[dates == last, "key"])
    assert set(insights.notes_of_plays(prof, since=last.to_pydatetime())["replay_key"]) == newest
    assert newest.isdisjoint(insights.notes_of_plays(prof, until=last.to_pydatetime())["replay_key"])
    # a naive time is UTC
    naive = (first + pd.Timedelta(seconds=1)).tz_localize(None).to_pydatetime()
    assert set(insights.notes_of_plays(prof, until=naive)["replay_key"]) == set(R.loc[dates == first, "key"])
