"""Remembered choices and the player's setup (shared with the command line through settings.json)."""

import datetime as dt

import pytest

from osu_coach.infra.settings import load_settings, save_settings
from tests.conftest import make_client, workspace

pytestmark = pytest.mark.usefixtures("_isolated")


def test_defaults(client):
    s = client.get("/api/settings").json()
    assert s["latest"] == 500 and s["date_range"] == "all" and s["replay_set"] == "all"
    assert s["level_override"] is None and s["source_mode"] == "library" and s["manual_comfort"] == 2.5
    assert s["rating_engine"] == "comfort"
    assert s["download_maps"] is True and s["skipped_installs"] == []


def test_downloads_and_skipped_installs_are_remembered(client):
    s = client.patch("/api/settings", json={"download_maps": False, "skipped_installs": ["C:/osu!"]}).json()
    assert s["download_maps"] is False and s["skipped_installs"] == ["C:/osu!"]
    saved = load_settings(workspace(client).cache_dir)
    assert saved["download_maps"] is False and saved["skipped_installs"] == ["C:/osu!"]
    assert client.patch("/api/settings", json={"skipped_installs": []}).json()["skipped_installs"] == []


def test_tournament_settings_are_off_by_default_and_remembered(client):
    assert client.get("/api/settings").json()["tournament_settings"] is False
    assert client.patch("/api/settings", json={"tournament_settings": True}).json()["tournament_settings"] is True
    assert load_settings(workspace(client).cache_dir)["tournament_settings"] is True
    assert client.patch("/api/settings", json={"tournament_settings": False}).json()["tournament_settings"] is False


def test_rating_engine_is_remembered_and_checked(client):
    assert client.patch("/api/settings", json={"rating_engine": "irt"}).json()["rating_engine"] == "irt"
    assert load_settings(workspace(client).cache_dir)["rating_engine"] == "irt"
    assert client.patch("/api/settings", json={"rating_engine": "magic"}).status_code == 422
    save_settings({"rating_engine": "magic"}, workspace(client).cache_dir)  # hand-edited
    assert client.get("/api/settings").json()["rating_engine"] == "comfort"


def test_patch_changes_only_the_given_fields(client):
    cache = workspace(client).cache_dir
    save_settings({"goals": [{"id": "x"}], "device": "mouse"}, cache)
    r = client.patch(
        "/api/settings",
        json={
            "latest": 1000,
            "date_range": "custom",
            "date_from": "2026-09-01",
            "date_to": "2026-09-30",
            "level_override": 5.5,
        },
    )
    assert r.status_code == 200
    s = r.json()
    assert (s["latest"], s["date_range"], s["date_from"], s["date_to"], s["level_override"]) == (
        1000,
        "custom",
        "2026-09-01",
        "2026-09-30",
        5.5,
    )
    saved = load_settings(cache)
    assert saved["goals"] == [{"id": "x"}] and saved["device"] == "mouse"  # untouched
    assert saved["date_from"] == "2026-09-01"  # ISO, as the CLI reads it


def test_null_clears_only_what_can_be_empty(client):
    client.patch("/api/settings", json={"level_override": 4.0, "latest": 100})
    s = client.patch("/api/settings", json={"level_override": None, "latest": None}).json()
    assert s["level_override"] is None and s["latest"] == 100


def test_level_override_range(client):
    assert client.patch("/api/settings", json={"level_override": 0.5}).status_code == 422
    assert client.patch("/api/settings", json={"level_override": 12.5}).status_code == 422


def test_values_the_app_doesnt_know_fall_back_to_defaults(client):
    save_settings(
        {"latest": 42, "date_range": "forever", "date_from": "not a date", "player": "Mot1one"},
        workspace(client).cache_dir,
    )
    s = client.get("/api/settings").json()
    assert (s["latest"], s["date_range"], s["date_from"], s["player"]) == (500, "all", None, "Mot1one")


def test_setup_defaults(client):
    s = client.get("/api/setup").json()
    assert s["device"] == "tablet" and s["keyboard"] == "standard" and s["client"] == "stable"
    assert s["screen_w_px"] == 1920 and s["area_w_mm"] is None


def test_setup_saves_sayo_settings_and_area_position(client):
    setup = client.get("/api/setup").json()
    setup.update(
        keyboard="sayo", sayo_rt_trigger_mm=0.1, sayo_rt_lower_mm=3.8, area_x_mm=76.0, area_y_mm=47.0, sayo_rt=True
    )
    r = client.put("/api/setup", json=setup)
    assert r.status_code == 200, r.text
    saved = load_settings(workspace(client).cache_dir)
    assert saved["keyboard"] == "sayo" and saved["sayo_rt_trigger_mm"] == 0.1 and saved["sayo_rt_lower_mm"] == 3.8
    assert saved["sayo_trigger_mm"] is None and saved["sayo_rt"] is True  # left empty / default on
    assert (saved["area_x_mm"], saved["area_y_mm"]) == (76.0, 47.0)
    assert saved["setup_saved"] is True
    assert client.get("/api/settings").json()["setup_saved"] is True


def test_a_setup_change_is_stamped_for_its_checks(client):
    """#131: a value replaced by another stamps its group of Setup Tips checks; the first save, a value entered where
    there was none and one cleared don't."""
    ws = workspace(client)
    setup = {**client.get("/api/setup").json(), "keyboard": "sayo", "sayo_rt_trigger_mm": 0.15, "area_w_mm": 100.0}
    client.put("/api/setup", json=setup)  # the first save describes the setup
    client.put("/api/setup", json={**setup, "sayo_rt_release_mm": 0.2})
    assert load_settings(ws.cache_dir)["setup_changed"] == {}
    client.put("/api/setup", json={**setup, "sayo_rt_trigger_mm": 0.2})  # and RT Release cleared again
    keys = ws.settings().setup_changed["keys"]
    assert set(ws.settings().setup_changed) == {"keys"}
    assert abs(keys - dt.datetime.now(dt.UTC)) < dt.timedelta(minutes=1)
    client.put("/api/setup", json={**setup, "sayo_rt_trigger_mm": 0.2, "area_w_mm": 90.0})
    assert ws.settings().setup_changed == {"keys": keys, "aim": ws.settings().setup_changed["aim"]}


def test_setup_zero_means_unknown_and_ranges_are_checked(client):
    setup = client.get("/api/setup").json()
    r = client.put("/api/setup", json={**setup, "area_w_mm": 0, "mouse_dpi": 0})
    assert r.status_code == 200 and r.json()["area_w_mm"] is None and r.json()["mouse_dpi"] is None
    assert client.put("/api/setup", json={**setup, "screen_w_px": 100}).status_code == 422
    assert client.put("/api/setup", json={**setup, "device": "joystick"}).status_code == 422
    assert client.put("/api/setup", json={**setup, "colour": "pink"}).status_code == 422


def test_the_setup_guide_is_shown_once(client):
    assert client.get("/api/settings").json()["onboarded"] is False
    assert client.patch("/api/settings", json={"onboarded": True}).json()["onboarded"] is True
    assert load_settings(workspace(client).cache_dir)["onboarded"] is True


def test_earlier_users_skip_the_setup_guide(tmp_path):
    save_settings({"latest": 1000}, tmp_path / "used")
    with make_client(tmp_path / "used") as c:
        assert c.get("/api/settings").json()["onboarded"] is True
    with make_client(tmp_path / "new") as c:  # a new data folder: the guide
        assert c.get("/api/settings").json()["onboarded"] is False
        c.put("/api/setup", json=c.get("/api/setup").json())  # saved during the guide, which isn't finished
    with make_client(tmp_path / "new") as c:
        assert c.get("/api/settings").json()["onboarded"] is False


def test_a_hand_edited_settings_file_does_not_break_the_pages(analysed):
    ws = workspace(analysed)
    s = load_settings(ws.cache_dir)
    save_settings({**s, "level_override": "fast", "goals": {"a": 1}, "hidden_maps": "x", "latest": "all"}, ws.cache_dir)
    for path in ("/api/setup", "/api/profile/overview", "/api/profile/tips", "/api/goals", "/api/maps/suggestions"):
        assert analysed.get(path).status_code == 200, path
    assert analysed.get("/api/settings").json()["level_override"] is None


def test_goals_the_pages_cant_read_are_kept_when_goals_are_saved(analysed):
    ws = workspace(analysed)
    broken = {"id": "hand", "skill": "aim", "target": "sixty"}
    good = {"id": "g1", "skill": "aim", "target": 60, "created": "2026-01-01", "deadline": "2099-01-01"}
    save_settings({**load_settings(ws.cache_dir), "goals": [good, broken]}, ws.cache_dir)
    shown = analysed.get("/api/goals").json()
    assert [g["id"] for g in shown["open"] + shown["done"]] == ["g1"]
    assert analysed.delete("/api/goals/g1").status_code == 200
    assert load_settings(ws.cache_dir)["goals"] == [broken]  # still there to be fixed by hand
