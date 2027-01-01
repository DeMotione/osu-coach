import json

from osu_coach.infra.devices import osu_input
from osu_coach.infra.devices.osu_input import Area


def _profile(tablet="Wacom CTL-4100", mode="OpenTabletDriver.Desktop.Output.AbsoluteMode", **area):
    t = {"Width": 54.0, "Height": 41.0, "X": 131.5, "Y": 27.0, "Rotation": 90.0} | area
    return {"Tablet": tablet, "OutputMode": {"Path": mode}, "AbsoluteModeSettings": {"Tablet": t}}


def test_opentabletdrivers_areas(tmp_path):
    f = tmp_path / "settings.json"
    relative = _profile(mode="OpenTabletDriver.Desktop.Output.RelativeMode")
    f.write_text(json.dumps({"Profiles": [_profile(), relative, _profile(Width=0), None]}), encoding="utf-8-sig")
    assert osu_input.otd_areas(f) == [Area(54.0, 41.0, 131.5, 27.0, 90.0, "Wacom CTL-4100")]
    for broken in ("", "[]", '{"Profiles": 3}', '{"Profiles": [{"AbsoluteModeSettings": []}]}'):
        f.write_text(broken)
        assert osu_input.otd_areas(f) == []
    assert osu_input.otd_areas(tmp_path / "none.json") == []


def test_lazers_tablet_and_mouse(tmp_path):
    ns = "osu.Framework.Input.Handlers"
    handlers = [
        {
            "$type": f"{ns}.Tablet.OpenTabletDriverHandler, osu.Framework",
            "AreaOffset": {"x": 23.31, "y": 64.99},
            "AreaSize": {"x": 56.0, "y": 42.0},
            "Rotation": 270.0,
            "Tablet": {"Name": "Wacom CTL-4100", "Size": {"x": 152.0, "y": 95.0}},
            "Enabled": True,
        },
        {"$type": f"{ns}.Pen.PenHandler, osu.Framework", "Sensitivity": 3.0},
        {
            "$type": "osu.Framework.Platform.Windows.WindowsMouseHandler, osu.Framework",
            "UseRelativeMode": True,
            "Sensitivity": 1.4,
        },
    ]
    (tmp_path / "input.json").write_text(json.dumps({"InputHandlers": handlers}))
    got = osu_input.lazer_input(tmp_path)
    assert got.area == Area(56.0, 42.0, 23.31, 64.99, 270.0, "Wacom CTL-4100", 152.0, 95.0)
    assert (got.tablet_on, got.sensitivity, got.raw_mouse) == (True, 1.4, True)
    assert osu_input.lazer_input(tmp_path / "nowhere") == osu_input.LazerInput()


def test_stables_sensitivity(tmp_path, monkeypatch):
    monkeypatch.setattr(osu_input.getpass, "getuser", lambda: "Me")
    assert osu_input.stable_sensitivity(tmp_path) is None
    (tmp_path / "osu!.cfg").write_text("MouseSpeed = 9\n")
    assert osu_input.stable_sensitivity(tmp_path) is None
    (tmp_path / "osu!.Me.cfg").write_text("# osu!\nMouseSpeed = 1.6\n")
    (tmp_path / "osu!.Other.cfg").write_text("MouseSpeed = 2\n")
    assert osu_input.stable_sensitivity(tmp_path) == 1.6


def test_the_tests_never_read_this_computers_driver():
    assert osu_input.otd_file() is None and osu_input.otd_running() is False
