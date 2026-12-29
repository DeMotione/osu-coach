"""Settings no device can have, or that can't work together, are never saved, whoever asks; what I had stays (#213)."""

import pytest

from osu_coach.infra.settings import load_settings, save_settings
from tests.conftest import workspace

pytestmark = pytest.mark.usefixtures("_isolated")

SAYO = {
    "keyboard": "sayo",
    "sayo_stroke_mm": 4.0,
    "sayo_trigger_mm": 0.4,
    "sayo_release_mm": 0.3,
    "sayo_rt": True,
    "sayo_rt_trigger_mm": 0.2,
    "sayo_rt_release_mm": 0.2,
    "sayo_full_stroke": False,
    "sayo_rt_upper_mm": 0.2,
    "sayo_rt_lower_mm": 3.8,
}


@pytest.mark.parametrize(
    ("wrong", "why"),
    [
        ({"sayo_rt_lower_mm": 0.2}, "RT Lower Bound must be deeper than RT Upper Bound."),
        ({"sayo_rt_lower_mm": 4.5}, "RT Lower Bound can't be more than the Stroke."),
        ({"sayo_release_mm": 0.5}, "Release can't be deeper than Trigger."),
        ({"sayo_rt_trigger_mm": 0.3}, "RT Trigger can't be more than RT Release."),
    ],
)
def test_key_settings_that_cant_work_together_are_refused_with_the_reason(client, wrong, why):
    setup = client.put("/api/setup", json=SAYO).json()
    refused = client.put("/api/setup", json={**setup, **wrong})
    assert refused.status_code == 422 and refused.json() == {"detail": why, "code": "impossible_setup"}
    assert client.get("/api/setup").json() == setup


def test_bounds_that_arent_used_dont_matter(client):
    same = {**SAYO, "sayo_rt_lower_mm": 0.2}
    assert client.put("/api/setup", json={**same, "sayo_full_stroke": True}).status_code == 200
    assert client.put("/api/setup", json={**same, "sayo_rt": False}).status_code == 200
    assert client.put("/api/setup", json={**same, "keyboard": "standard"}).status_code == 200


def test_keys_saved_wrong_before_dont_keep_my_other_settings_from_being_saved(client):
    cache = workspace(client).cache_dir
    save_settings({**load_settings(cache), **SAYO, "sayo_rt_lower_mm": 0.2, "setup_saved": True}, cache)
    setup = client.get("/api/setup").json()
    saved = client.put("/api/setup", json={**setup, "area_w_mm": 70})
    assert saved.status_code == 200 and saved.json()["area_w_mm"] == 70


@pytest.mark.parametrize(
    "wrong",
    [{"tablet_w_mm": 0.1}, {"area_h_mm": 0.01}, {"mouse_dpi": 1}, {"ingame_sens": 0.01}, {"sayo_stroke_mm": 0.1}],
)
def test_sizes_no_device_has_are_refused(client, wrong):
    assert client.put("/api/setup", json=wrong).status_code == 422


def test_a_size_no_device_has_in_an_old_file_is_to_be_entered_again(client):
    cache = workspace(client).cache_dir
    save_settings({**load_settings(cache), "mouse_dpi": 1, "area_w_mm": 70}, cache)
    setup = client.get("/api/setup").json()
    assert setup["mouse_dpi"] is None and setup["area_w_mm"] == 70


def test_a_date_range_that_ends_before_it_starts_is_refused(client):
    wrong = {"date_range": "custom", "date_from": "2030-01-01", "date_to": "2020-01-01"}
    assert client.patch("/api/settings", json=wrong).status_code == 422
    assert client.get("/api/settings").json()["date_range"] == "all"


@pytest.mark.parametrize("wrong", [{"comfort": 99}, {"kappa": 99}])
def test_a_playlist_of_impossible_stars_is_refused(client, wrong):
    assert client.get("/api/playlists", params=wrong).status_code == 422
    assert client.post("/api/playlists/search", json=wrong).status_code == 422
