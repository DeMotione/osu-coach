"""osu! coach compares Gear with my devices themselves, tells me what differs and leaves the choice to me. It never
changes a device, nor Gear by itself."""

import json

import pytest

from osu_coach.infra.devices import osu_input, sayo
from osu_coach.infra.settings import load_settings, save_settings
from tests.conftest import workspace
from tests.infra.devices.keypad import Keypad, key_bytes

pytestmark = pytest.mark.usefixtures("_isolated")


@pytest.fixture
def keypad(monkeypatch):
    read = sayo.read

    def plug(pad):
        monkeypatch.setattr(sayo, "read", lambda: read(pad))
        return pad

    return plug


@pytest.fixture
def lazer(client, tmp_path):
    """My osu!lazer: ``lazer(tablet={...}, mouse={...})`` changes its settings."""
    root = tmp_path / "lazer"
    (root / "files").mkdir(parents=True)
    (root / "client.realm").touch()
    cache = workspace(client).cache_dir
    save_settings({**load_settings(cache), "install_paths": [str(root)], "client": "lazer"}, cache)
    workspace(client).installs(refresh=True)
    ns = "osu.Framework.Input.Handlers"

    def change(tablet=None, mouse=None):
        t = {
            "$type": f"{ns}.Tablet.OpenTabletDriverHandler, osu.Framework",
            "AreaOffset": {"x": 34.0, "y": 25.0},
            "AreaSize": {"x": 56.0, "y": 42.0},
            "Rotation": 0.0,
            "Tablet": {"Name": "Wacom CTL-4100", "Size": {"x": 152.0, "y": 95.0}},
            "Enabled": True,
        }
        m = {"$type": f"{ns}.Mouse.MouseHandler, osu.Framework", "UseRelativeMode": True, "Sensitivity": 1.0}
        handlers = [t | (tablet or {}), m | (mouse or {})]
        (root / "input.json").write_text(json.dumps({"InputHandlers": handlers}))

    change()
    return change


@pytest.fixture
def otd(monkeypatch, tmp_path):
    """OpenTabletDriver, with an area of its own."""

    def install(running):
        area = {"Width": 60.0, "Height": 45.0, "X": 131.5, "Y": 27.0, "Rotation": 90.0}
        f = tmp_path / "otd.json"
        f.write_text(json.dumps({"Profiles": [{"Tablet": "CTL-4100", "AbsoluteModeSettings": {"Tablet": area}}]}))
        monkeypatch.setattr(osu_input, "otd_file", lambda: f)
        monkeypatch.setattr(osu_input, "otd_running", lambda: running)

    return install


def _part(client, part):
    sources = client.get("/api/devices").json()["sources"]
    return next((s for s in sources if s["part"] == part), None)


def _take(client, source):
    setup = client.get("/api/setup").json()
    r = client.put("/api/setup", json={**setup, **source["values"]})
    assert r.status_code == 200, r.text


def test_my_keypads_settings_are_read_and_can_be_taken_into_gear(client, keypad):
    pad = keypad(Keypad())
    client.put("/api/setup", json={"keyboard": "sayo", "sayo_trigger_mm": 0.25, "sayo_stroke_mm": 4})
    before = client.get("/api/setup").json()
    keys = _part(client, "keys")
    assert (keys["name"], keys["state"], keys["ask"]) == ("SayoDevice O3C", "different", True)
    assert {"label": "Trigger", "gear": "0.25 mm", "device": "0.4 mm"} in keys["differences"]
    assert {"label": "RT Trigger", "gear": None, "device": "0.3 mm"} in keys["differences"]
    assert "Stroke" not in [d["label"] for d in keys["differences"]]
    assert client.get("/api/setup").json() == before  # Gear is mine to change

    _take(client, keys)
    assert client.get("/api/setup").json()["sayo_rt_lower_mm"] == 3.8
    keys = _part(client, "keys")
    assert (keys["state"], keys["differences"], keys["ask"]) == ("same", [], False)
    assert all(p[4] == 4 and not any(p[8:]) for p in pad.sent)  # only ever asked, nothing written


def test_once_i_keep_gear_im_not_asked_again_until_the_device_changes(client, keypad):
    keypad(Keypad())
    assert _part(client, "keys")["ask"]
    assert client.post("/api/devices/keep", json={"parts": ["keys"]}).status_code == 200
    keys = _part(client, "keys")
    assert (keys["state"], keys["ask"]) == ("different", False)
    keypad(Keypad([key_bytes(trigger=500)] * 3))
    assert _part(client, "keys")["ask"]


def test_keys_set_differently_are_pointed_out(client, keypad):
    keypad(Keypad([key_bytes(), key_bytes(trigger=700), key_bytes()]))
    assert "set differently" in _part(client, "keys")["note"]


def test_a_keypad_that_cant_be_read_says_why_and_one_that_isnt_there_says_nothing(client, keypad, monkeypatch):
    monkeypatch.setattr(sayo, "ANSWER_S", 0.01)
    assert _part(client, "keys") is None
    keypad(Keypad(silent=True))
    keys = _part(client, "keys")
    assert keys["state"] == "unreadable" and keys["note"] and not keys["ask"]


def test_my_area_is_compared_with_the_driver_i_use(client, lazer, otd):
    client.put("/api/setup", json={"client": "lazer", "area_w_mm": 56, "area_h_mm": 42})
    assert _part(client, "tablet")["name"] == "osu!lazer"
    otd(running=False)  # installed, but lazer reads the tablet itself
    assert _part(client, "tablet")["name"] == "osu!lazer"
    otd(running=True)
    tablet = _part(client, "tablet")
    assert tablet["name"] == "OpenTabletDriver"
    assert {"label": "Area rotation", "gear": "0°", "device": "90°"} in tablet["differences"]
    # what I choose counts, whatever runs
    setup = client.get("/api/setup").json()
    client.put("/api/setup", json={**setup, "tablet_driver": "lazer"})
    tablet = _part(client, "tablet")
    assert tablet["name"] == "osu!lazer"
    _take(client, tablet)
    assert _part(client, "tablet")["state"] == "same"


def test_lazers_tablet_switched_off_means_opentabletdriver(client, lazer, otd):
    client.put("/api/setup", json={"client": "lazer"})
    otd(running=False)
    lazer(tablet={"Enabled": False})
    assert _part(client, "tablet")["name"] == "OpenTabletDriver"


def test_my_mouse_sensitivity_is_compared_with_osus(client, lazer):
    client.put("/api/setup", json={"client": "lazer", "device": "mouse", "ingame_sens": 1.0})
    assert _part(client, "tablet") is None and _part(client, "mouse")["state"] == "same"
    lazer(mouse={"Sensitivity": 1.3})
    mouse = _part(client, "mouse")
    assert mouse["differences"] == [{"label": "osu! sensitivity", "gear": "1", "device": "1.3"}]
    _take(client, mouse)
    assert client.get("/api/setup").json()["ingame_sens"] == 1.3
    lazer(mouse={"UseRelativeMode": False})
    assert _part(client, "mouse")["state"] == "unreadable"


def test_the_check_at_start_is_on_until_i_switch_it_off(client):
    assert client.get("/api/settings").json()["auto_devices"] is True
    assert client.patch("/api/settings", json={"auto_devices": False}).json()["auto_devices"] is False
    assert client.get("/api/settings").json()["auto_devices"] is False
