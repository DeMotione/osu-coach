import io
import json
import zipfile

import pytest

from osu_coach.common.errors import Invalid
from osu_coach.infra import skins
from osu_coach.infra.replays.detect import Install

PNG = b"\x89PNG\r\n\x1a\n"  # never decoded: only copied


def _stable(root, name="My Skin", ini="", files=("hitcircle.png",), in_use=True):
    folder = root / "Skins" / name
    folder.mkdir(parents=True)
    (root / "Songs").mkdir(exist_ok=True)
    if in_use:
        (root / "osu!.player.cfg").write_text(f"Skin = {name}\n", encoding="utf-8")
    if ini:
        (folder / "skin.ini").write_text(ini, encoding="utf-8")
    for f in files:
        (folder / f).parent.mkdir(parents=True, exist_ok=True)
        (folder / f).write_bytes(PNG + f.encode())
    return Install("stable", root)


def _osk(files: dict[str, bytes]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for k, v in files.items():
            z.writestr(k, v)
    return buf.getvalue()


def test_reads_the_skin_ini_and_falls_back_to_osu_defaults():
    ini = skins.parse_ini(
        "\ufeff[General]\nName: Cool // a comment\nCursorExpand: 0\nAllowSliderBallTint: 1\nHitCircleOverlayAboveNumer: 0\n"
        "[Colours]\nCombo1: 255,0,0\nCombo2 : 0, 0, 255\nSliderBorder: 10,20,30\nSliderTrackOverride: 1,2,3\n"
        "[Fonts]\nHitCirclePrefix: fonts\\num\nHitCircleOverlap: 3\n"
    )
    assert ini["name"] == "Cool"
    assert ini["combo_colours"] == [[255, 0, 0], [0, 0, 255]]
    assert ini["slider_border"] == [10, 20, 30] and ini["slider_track"] == [1, 2, 3]
    assert ini["cursor_expand"] is False and ini["cursor_rotate"] is True and ini["allow_slider_ball_tint"] is True
    assert ini["overlay_above_number"] is False
    assert ini["hit_circle_prefix"] == "fonts/num" and ini["hit_circle_overlap"] == 3
    empty = skins.parse_ini("")
    assert empty["combo_colours"] == skins.DEFAULT_COMBO and empty["slider_border"] == [255, 255, 255]


def test_finds_stable_skins_and_the_one_in_use_and_lazer_exports(tmp_path):
    stable = _stable(tmp_path / "osu")
    (tmp_path / "osu" / "Skins" / "Other").mkdir()
    lazer_root = tmp_path / "lazer"
    (lazer_root / "exports").mkdir(parents=True)
    (lazer_root / "exports" / "Argon Plus.osk").write_bytes(b"")
    (lazer_root / "exports" / "a replay.osr").write_bytes(b"")
    found = skins.found([stable, Install("lazer", lazer_root)])
    assert [(f.ref, f.name, f.source, f.in_use) for f in found] == [
        ("stable:My Skin", "My Skin", "stable", True),
        ("stable:Other", "Other", "stable", False),
        ("lazer:Argon Plus.osk", "Argon Plus", "lazer", False),
    ]


def test_imports_only_what_the_player_draws_preferring_hd_images(tmp_path):
    inst = _stable(
        tmp_path / "osu",
        ini="[General]\nName: Shown Name\n[Fonts]\nHitCirclePrefix: fonts/score\n",
        files=(
            "hitcircle.png", "hitcircle@2x.png", "approachcircle.png", "sliderb0.png", "sliderb1.png",
            "hit300-0@2x.png", "fonts/score-1.png", "default-2.png", "menu-background.jpg", "cursor.jpg",
        ),
    )  # fmt: skip
    sid = skins.import_found(tmp_path / "cache", [inst], "stable:My Skin")
    meta = skins.skin(tmp_path / "cache", sid)
    assert meta["name"] == "Shown Name" and meta["source"] == "stable"
    assert meta["elements"] == {
        "hitcircle": {"file": "hitcircle.png", "scale": 2},
        "approachcircle": {"file": "approachcircle.png", "scale": 1},
        "sliderb": {"file": "sliderb.png", "scale": 1},
        "hit300": {"file": "hit300.png", "scale": 2},
        "default-1": {"file": "default-1.png", "scale": 1},  # the numbers by the skin's prefix, not default-
        "cursor": {"file": "cursor.jpg", "scale": 1},
    }
    assert skins.skin_file(tmp_path / "cache", sid, "hitcircle.png").read_bytes() == PNG + b"hitcircle@2x.png"
    names = sorted(p.name for p in (tmp_path / "cache" / "skins" / sid).iterdir())
    assert names == sorted([*(e["file"] for e in meta["elements"].values()), "meta.json"])


def test_imports_an_osk_with_its_files_in_a_folder(tmp_path):
    data = _osk({"Skin/skin.ini": b"[Colours]\nCombo1: 1,2,3\n", "Skin/hitcircle.png": PNG, "Skin/sounds/x.wav": b"1"})
    sid = skins.import_osk(tmp_path, "Lazer Skin.osk", data)
    meta = skins.skin(tmp_path, sid)
    assert meta["name"] == "Lazer Skin" and meta["ini"]["combo_colours"] == [[1, 2, 3]]
    assert list(meta["elements"]) == ["hitcircle"]
    skins.choose(tmp_path, sid)
    assert skins.chosen(tmp_path) == sid
    skins.choose(tmp_path, None)
    assert skins.chosen(tmp_path) is None


def test_a_skin_without_a_hit_circle_or_not_a_zip_is_refused(tmp_path):
    with pytest.raises(Invalid) as e:
        skins.import_osk(tmp_path, "argon.osk", _osk({"skin.ini": b"[General]\nName: Argon\n"}))
    assert e.value.code == "skin_empty"
    with pytest.raises(Invalid) as e:
        skins.import_osk(tmp_path, "x.osk", b"not a zip")
    assert e.value.code == "not_a_skin"


def test_a_file_is_served_only_from_the_skins_own_listing(tmp_path):
    sid = skins.import_osk(tmp_path, "s.osk", _osk({"hitcircle.png": PNG}))
    (tmp_path / "secret.png").write_bytes(b"x")
    assert skins.skin_file(tmp_path, sid, "../../secret.png") is None
    assert skins.skin_file(tmp_path, "..", "secret.png") is None
    assert skins.skin_file(tmp_path, sid, "meta.json") is None
    assert json.loads((tmp_path / "skins" / sid / "meta.json").read_text())["id"] == sid


def test_keeps_the_skins_hit_sound_and_no_other_sound(tmp_path):
    data = _osk(
        {"hitcircle.png": PNG, "normal-hitnormal.wav": b"RIFF", "soft-hitclap.wav": b"RIFF", "combobreak.mp3": b"ID3"}
    )
    sid = skins.import_osk(tmp_path, "Sounds.osk", data)
    elements = skins.skin(tmp_path, sid)["elements"]
    assert elements["normal-hitnormal"]["file"] == "normal-hitnormal.wav"
    assert not {"soft-hitclap", "combobreak"} & set(elements)
