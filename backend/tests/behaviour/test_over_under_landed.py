"""The Aim page's maps of overaim and underaim show where the missed clicks landed around the circle, as on the screen:
an overaimed one past it in the direction of the jump, an underaimed one on the side the jump came from (#215)."""

import numpy as np
import pandas as pd
import pytest

from osu_coach.common import frames
from osu_coach.domain.player.measures.aim_spots import landed
from osu_coach.features.dashboard.charts import LANDED_DRAWN, over_under
from tests.conftest import workspace

pytestmark = pytest.mark.usefixtures("_isolated")


def _missed(dx, dy, along, cross, n=1):
    """``n`` jumps moving ``dx``, ``dy`` (osu!px, y down), missed ``along`` and ``cross`` radii off."""
    return pd.DataFrame(
        {
            "x": 256.0 + dx, "y": 192.0 + dy, "start_x": 256.0, "start_y": 192.0, "kind": "circle", "played": True,
            "head_hit": False, "miss_reason": "aim", "along": along, "cross": cross,
            "dist_norm": np.hypot(dx, dy) / 72, "run_len": 1, "run_pos": 0, "spaced_stream": False,
            "replay_key": "play", "stars": 5.0, "w": 1.0,
        },
        index=range(n),
    )  # fmt: skip


@pytest.mark.parametrize(("dx", "dy"), [(200, 0), (-200, 0), (0, 150), (0, -150), (120, -90)])
def test_a_click_lands_past_the_circle_when_overaimed_and_short_of_it_when_underaimed(dx, dy):
    way = np.array([dx, dy]) / np.hypot(dx, dy)
    over = over_under(_missed(dx, dy, 1.4, 0.0))["over"]
    under = over_under(_missed(dx, dy, -1.4, 0.0))["under"]
    assert [over["landed_x"][0], over["landed_y"][0]] == pytest.approx(1.4 * way)
    assert [under["landed_x"][0], under["landed_y"][0]] == pytest.approx(-1.4 * way)


def test_the_clicks_are_where_they_landed_on_the_screen(analysed):
    O = frames.objects(workspace(analysed).profile())
    O = O[O["along"].notna()]
    x, y = landed(O["along"], O["cross"], O["x"] - O["start_x"], O["y"] - O["start_y"])
    assert len(O) > 50
    assert x == pytest.approx((O["err_dx"] / O["radius"]).to_numpy(), abs=1e-3)
    assert y == pytest.approx((O["err_dy"] / O["radius"]).to_numpy(), abs=1e-3)


def test_every_missed_click_is_shown_or_a_sample_when_there_are_very_many():
    assert len(over_under(_missed(200, 0, 1.4, 0.0, n=40))["over"]["landed_x"]) == 40
    many = over_under(_missed(200, 0, 1.4, 0.0, n=LANDED_DRAWN + 500))["over"]
    assert many["misses"] == LANDED_DRAWN + 500 and len(many["landed_x"]) == LANDED_DRAWN
