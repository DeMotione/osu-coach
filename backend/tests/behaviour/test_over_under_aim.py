"""The Aim page shows which jumps a player overaims (the click lands past the note) and which they underaim (short of
it), apart from each other, by the direction and length of the jump: only the movements missed that way clearly more
often than their usual are coloured (#199)."""

import numpy as np
import pandas as pd
import pytest

from osu_coach.features.dashboard.charts import over_under

pytestmark = pytest.mark.usefixtures("_isolated")

FAINT = 0.3  # heat below this is a faint colour: what chance alone can colour


def _jumps(n, seed, over, under, *, plays=10, stars=5.0, **columns):
    """``n`` jumps between random notes in ``plays`` plays of ``stars``, missed past the note at the rate ``over`` and
    short of it at ``under`` (a number, or one per movement)."""
    rng = np.random.default_rng(seed)
    x0, y0, x, y = (rng.uniform(0, m, n) for m in (512, 384, 512, 384))
    dx, dy = x - x0, y - y0
    u = rng.uniform(size=n)
    po, pu = (np.broadcast_to(r(dx, dy) if callable(r) else r, n) for r in (over, under))
    past, short = u < po, (u >= po) & (u < po + pu)
    frame = pd.DataFrame(
        {
            "x": x, "y": y, "start_x": x0, "start_y": y0, "kind": "circle", "played": True,
            "head_hit": ~(past | short), "miss_reason": np.where(past | short, "aim", None),
            "along": np.where(past, 1.2, np.where(short, -1.2, 0.1)), "cross": 0.2,
            "dist_norm": np.hypot(dx, dy) / 72, "run_len": 1, "run_pos": 0, "spaced_stream": False,
            "replay_key": [f"play-{i % plays}" for i in range(n)], "stars": stars, "w": 1.0,
        }
    )  # fmt: skip
    for name, values in columns.items():
        frame[name] = values
    return frame


def _clear(way):
    """The clearly coloured misses' movements."""
    hot = np.array(way["heat"]) >= FAINT
    return np.array(way["x"])[hot], np.array(way["y"])[hot]


def test_the_movements_I_overaim_and_those_I_underaim_are_on_their_own_maps():
    h = over_under(
        _jumps(60_000, 1, lambda dx, _: np.where(dx < -150, 0.06, 0.01), lambda _, dy: np.where(dy < -120, 0.08, 0.01))
    )
    ox, _ = _clear(h["over"])
    _, uy = _clear(h["under"])
    assert len(ox) > 100 and (ox < -110).mean() > 0.95  # long jumps to the left: past the note
    assert len(uy) > 100 and (uy < -80).mean() > 0.95  # long jumps up: short of it


def test_missing_every_movement_alike_leaves_both_maps_grey():
    h = over_under(_jumps(100_000, 2, 0.02, 0.03))
    assert h["over"]["misses"] > 1000 and h["under"]["misses"] > 2000
    assert len(_clear(h["over"])[0]) == 0 and len(_clear(h["under"])[0]) == 0


def test_a_click_beside_the_note_is_neither_overaim_nor_underaim():
    O = _jumps(20_000, 3, 0.05, 0.05)
    O["cross"] = np.where(O["head_hit"], 0.1, 1.5)
    h = over_under(O)
    assert h["misses"] == h["beside"] > 1000
    assert h["over"]["misses"] == h["under"]["misses"] == 0


def test_the_later_notes_of_tight_streams_and_plays_far_above_my_level_dont_count():
    mine = _jumps(10_000, 4, 0.02, 0.02)
    streams = _jumps(5_000, 5, 0.5, 0.4, run_len=8, run_pos=3)
    hard = _jumps(3_000, 6, 0.5, 0.4, plays=2, stars=8.0)
    hard["replay_key"] = "hard-" + hard["replay_key"]
    alone = over_under(mine, 5.0)
    h = over_under(pd.concat([mine, streams, hard], ignore_index=True), 5.0)
    assert h["hard_plays"] == 2 and h["plays"] == 10
    assert (h["jumps"], h["misses"]) == (alone["jumps"], alone["misses"])


def test_the_days_I_pick_limit_the_replays(analysed):
    every = analysed.get("/api/profile/aim-over-under").json()
    assert every["jumps"] > every["misses"] >= every["over"]["misses"] + every["under"]["misses"] > 0
    assert every["misses"] == every["over"]["misses"] + every["under"]["misses"] + every["beside"]
    newest = max(r["played_at"] for r in analysed.get("/api/profile/replays").json())
    picked = analysed.get("/api/profile/aim-over-under", params={"since": newest}).json()
    assert picked["plays"] == 1 < every["plays"] and picked["jumps"] < every["jumps"]
    bad = analysed.get("/api/profile/aim-over-under", params={"since": "2024-02-01T00:00:00Z", "until": "2024-01-01"})
    assert bad.status_code == 422 and bad.json()["code"] == "invalid_date_range"


def test_no_jumps_is_not_an_error():
    h = over_under(pd.DataFrame())
    assert h["jumps"] == 0 and h["over"]["misses"] == h["under"]["misses"] == 0
