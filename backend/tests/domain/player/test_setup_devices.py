import pytest

from osu_coach.domain.player.setup import Setup, differing, on_tablet

FOUND = {
    "keyboard": "sayo",
    "sayo_trigger_mm": 0.4,
    "sayo_rt": True,
    "sayo_rt_trigger_mm": 0.3,
    "sayo_full_stroke": False,
    "sayo_rt_upper_mm": 0.4,
}


def test_only_settings_in_use_differ():
    s = Setup(keyboard="sayo", sayo_trigger_mm=0.4, sayo_rt_trigger_mm=0.3, sayo_rt_upper_mm=0.4)
    assert differing(s, FOUND) == []  # RT Mode counts as on, Full Stroke as off, until they are entered
    s.sayo_rt_upper_mm = None
    assert differing(s, FOUND) == ["sayo_rt_upper_mm"]
    assert differing(s, FOUND | {"sayo_full_stroke": True}) == ["sayo_full_stroke"]
    assert differing(s, FOUND | {"sayo_rt": False, "sayo_rt_trigger_mm": 1.0}) == ["sayo_rt"]


def test_rounding_is_no_difference():
    s = Setup(area_w_mm=56.0, area_rotation=None, ingame_sens=1.0)
    assert differing(s, {"area_w_mm": 56.04, "area_rotation": 360.0, "ingame_sens": 1.004}) == []
    assert differing(s, {"area_w_mm": 56.1, "area_rotation": 90.0, "ingame_sens": 1.01}) == [
        "area_w_mm",
        "area_rotation",
        "ingame_sens",
    ]


@pytest.mark.parametrize(
    ("rotation", "there"), [(None, (2, 1)), (0, (2, 1)), (90, (-1, 2)), (180, (-2, -1)), (270, (1, -2))]
)
def test_a_movement_on_the_screen_in_the_tablets_own_x_and_y(rotation, there):
    assert on_tablet(2, 1, rotation) == pytest.approx(there)
