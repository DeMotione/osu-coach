"""The Aim page's map shows where on the tablet a player's aim fails: their aim misses or, as they choose, the slider
ends they miss, in the replays of the days they pick. Only spots missed clearly more often than their own average are
coloured, so the map shows the weak spots however many plays there are; misses that aren't the aim's (inside a
stream, a tap too early or too late) and plays far above their level don't count (#199)."""

import numpy as np
import pandas as pd
import pytest

from osu_coach.features.dashboard.charts import aim_heat

pytestmark = pytest.mark.usefixtures("_isolated")

FAINT = 0.3  # heat below this is a faint pink: what chance alone can colour


def test_misses_and_missed_slider_ends_are_two_maps_and_the_days_picked_limit_the_replays(analysed):
    misses = analysed.get("/api/profile/aim-heat", params={"kind": "misses"}).json()
    ends = analysed.get("/api/profile/aim-heat", params={"kind": "slider_ends"}).json()
    # the misses count the notes; the slider ends only the ends of sliders, a map of their own
    assert (misses["kind"], ends["kind"]) == ("misses", "slider_ends")
    assert misses["notes"] > ends["notes"] > 0
    newest = max(r["played_at"] for r in analysed.get("/api/profile/replays").json())
    picked = analysed.get("/api/profile/aim-heat", params={"kind": "misses", "since": newest}).json()
    assert picked["plays"] == 1 < misses["plays"]
    assert picked["notes"] < misses["notes"]


def _plays(n, seed, rate, *, plays=10, stars=5.0, **columns):
    """``n`` single notes over the playfield in ``plays`` plays of ``stars``, missed by aim at ``rate`` (a number, or
    one per note)."""
    rng = np.random.default_rng(seed)
    x, y = rng.uniform(0, 512, n), rng.uniform(0, 384, n)
    missed = rng.uniform(size=n) < (rate(x, y) if callable(rate) else rate)
    frame = pd.DataFrame(
        {
            "x": x,
            "y": y,
            "kind": "circle",
            "played": True,
            "head_hit": ~missed,
            "miss_reason": np.where(missed, "aim", None),
            "run_len": 1,
            "run_pos": 0,
            "replay_key": [f"play-{i % plays}" for i in range(n)],
            "stars": stars,
            "w": 1.0,
        }
    )
    for name, values in columns.items():
        frame[name] = values
    return frame


def _hot(h, inside):
    """The share of the map's hot misses that are ``inside(x, y)``, and how many hot misses there are."""
    x, y = np.array(h["x"]), np.array(h["y"])
    return (inside(x, y).mean() if len(x) else 0.0), len(x)


def _grey(h, inside=lambda x, y: np.ones(len(x), bool)):
    """No spot is clearly coloured (``inside(x, y)``): chance may leave a few misses a faint pink, no more."""
    x, y, heat = np.array(h["x"]), np.array(h["y"]), np.array(h["heat"])
    heat = heat[inside(x, y)] if len(x) else heat
    return heat.max(initial=0.0) < FAINT and len(heat) <= 0.06 * max(h["misses"], 1)


def test_misses_at_my_usual_rate_leave_the_map_grey_however_many_plays_I_have():
    h = aim_heat(_plays(150_000, 1, 0.06, plays=150), "misses")
    assert h["misses"] > 8000
    assert _grey(h)


def test_a_part_of_the_tablet_where_I_miss_more_is_coloured_and_the_rest_is_not():
    h = aim_heat(_plays(60_000, 2, lambda x, y: np.where(x < 128, 0.15, 0.05)), "misses")
    share, hot = _hot(h, lambda x, y: x < 150)
    assert hot > 300 and share > 0.95 and max(h["heat"]) >= FAINT
    stronger = aim_heat(_plays(60_000, 2, lambda x, y: np.where(x < 128, 0.25, 0.05)), "misses")
    assert np.mean(stronger["heat"]) > np.mean(h["heat"])  # missed more often there: pinker


def test_a_spot_is_not_hot_because_more_notes_are_there():
    rng = np.random.default_rng(3)
    O = _plays(60_000, 3, 0.05)
    O.loc[: len(O) // 2, "x"] = rng.uniform(256, 512, len(O) // 2 + 1)  # three times the notes on the right half
    assert _grey(aim_heat(O, "misses"))


def test_missing_notes_inside_a_stream_is_not_an_aim_weakness_but_missing_its_first_note_is():
    O = _plays(60_000, 4, 0.04)
    corner = ((O["x"] < 128) & (O["y"] < 96)).to_numpy()
    rng = np.random.default_rng(4)
    O["run_len"] = np.where(corner, 8, 1)
    O["run_pos"] = np.where(corner, rng.integers(0, 8, len(O)), 0)
    # the later notes of the corner's streams are missed half the time: tapping, not aim
    later = corner & (O["run_pos"] > 0).to_numpy()
    O.loc[later, "head_hit"] = rng.uniform(size=later.sum()) > 0.5
    O.loc[later, "miss_reason"] = np.where(O.loc[later, "head_hit"], None, "aim")
    h = aim_heat(O, "misses")
    assert h["stream_notes"] == later.sum()
    assert _grey(h, lambda x, y: (x < 140) & (y < 110))
    # the first notes of those streams missed half the time: that is aim
    first = corner & (O["run_pos"] == 0).to_numpy()
    O.loc[first, "head_hit"] = rng.uniform(size=first.sum()) > 0.5
    O.loc[first, "miss_reason"] = np.where(O.loc[first, "head_hit"], None, "aim")
    h = aim_heat(O, "misses")
    share, hot = _hot(h, lambda x, y: (x < 140) & (y < 110))
    assert hot > 0 and share > 0.9 and max(h["heat"]) >= FAINT


def test_missing_notes_of_a_spaced_stream_is_aim_as_the_cursor_travels_to_each():
    O = _plays(60_000, 4, 0.04)
    corner = ((O["x"] < 128) & (O["y"] < 96)).to_numpy()
    rng = np.random.default_rng(4)
    O["run_len"] = np.where(corner, 8, 1)
    O["run_pos"] = np.where(corner, rng.integers(0, 8, len(O)), 0)
    O["spaced_stream"] = corner  # its circles apart: the cursor has to get to every note
    later = corner & (O["run_pos"] > 0).to_numpy()
    O.loc[later, "head_hit"] = rng.uniform(size=later.sum()) > 0.5
    O.loc[later, "miss_reason"] = np.where(O.loc[later, "head_hit"], None, "aim")
    h = aim_heat(O, "misses")
    assert h["stream_notes"] == 0
    share, hot = _hot(h, lambda x, y: (x < 140) & (y < 110))
    assert hot > 0 and share > 0.9 and max(h["heat"]) >= FAINT


def test_a_tap_too_early_or_too_late_is_not_an_aim_miss():
    O = _plays(60_000, 5, 0.04)
    right = (O["x"] > 384).to_numpy()
    rng = np.random.default_rng(5)
    mistimed = right & (rng.uniform(size=len(O)) < 0.2)
    O.loc[mistimed, "head_hit"] = False
    O.loc[mistimed, "miss_reason"] = rng.choice(["early", "late", "notelock", "no_tap"], mistimed.sum())
    h = aim_heat(O, "misses")
    assert h["tapping_misses"] >= mistimed.sum() * 0.9
    assert _grey(h, lambda x, y: x > 370)


def test_plays_far_above_my_level_dont_fill_the_map():
    mine = _plays(40_000, 6, 0.05, plays=40, stars=5.0)
    # two 8★ plays at a 5★ level: missed 60% of the time, all over the bottom half
    hard = _plays(3000, 7, lambda x, y: np.where(y > 192, 0.6, 0.2), plays=2, stars=8.0)
    hard["replay_key"] = "hard-" + hard["replay_key"]
    h = aim_heat(pd.concat([mine, hard], ignore_index=True), "misses", level=5.0)
    assert h["hard_plays"] == 2 and h["plays"] == 40
    assert _grey(h)
