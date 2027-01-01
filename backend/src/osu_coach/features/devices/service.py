"""The setup in Gear next to what the devices are really set to. It only reads and compares: the player decides which of
the two is right."""

from __future__ import annotations

import math
from collections.abc import Sequence
from pathlib import Path
from typing import TYPE_CHECKING

from pydantic import ValidationError

from osu_coach.common.setup import SetupModel
from osu_coach.domain.player.setup import Setup, differing
from osu_coach.features.devices.schemas import DeviceCheck, DeviceSource, SettingDifference
from osu_coach.infra.devices import osu_input, sayo

if TYPE_CHECKING:
    from osu_coach.app.workspace import Workspace

LABELS = {
    "keyboard": "Keys",
    "sayo_stroke_mm": "Stroke",
    "sayo_trigger_mm": "Trigger",
    "sayo_release_mm": "Release",
    "sayo_rt": "RT Mode",
    "sayo_rt_trigger_mm": "RT Trigger",
    "sayo_rt_release_mm": "RT Release",
    "sayo_full_stroke": "Full Stroke",
    "sayo_rt_upper_mm": "RT Upper Bound",
    "sayo_rt_lower_mm": "RT Lower Bound",
    "area_w_mm": "Area width",
    "area_h_mm": "Area height",
    "area_x_mm": "Area X",
    "area_y_mm": "Area Y",
    "area_rotation": "Area rotation",
    "tablet_w_mm": "Tablet width",
    "tablet_h_mm": "Tablet height",
    "ingame_sens": "osu! sensitivity",
}
KEYBOARDS = {"standard": "Keyboard", "rapid_trigger": "Rapid trigger", "sayo": "SayoDevice"}
OTD, LAZER, STABLE = "OpenTabletDriver", "osu!lazer", "osu!stable"


def _shown(name: str, v: object) -> str | None:
    if name == "sayo_rt":
        return "Off" if v is False else "On"
    if name == "sayo_full_stroke":
        return "On" if v else "Off"
    if name == "area_rotation":
        return f"{float(v or 0):g}°"  # type: ignore[arg-type]
    if name == "keyboard":
        return KEYBOARDS.get(str(v), str(v))
    if v is None:
        return None
    return f"{v:g} mm" if name.endswith("_mm") else f"{v:g}"


def _possible(values: dict) -> dict:
    """The values a setup can hold (others can't be compared, or saved)."""
    out = {}
    for k, v in values.items():
        if v is None or (isinstance(v, float) and not math.isfinite(v)):
            continue
        try:
            SetupModel.model_validate({k: v})
        except ValidationError:
            continue
        out[k] = v
    return out


def _source(ws: Workspace, setup: Setup, part: str, name: str, values: dict, note: str | None = None) -> DeviceSource:
    values = _possible(values)
    other = differing(setup, values)
    return DeviceSource(
        part=part,
        name=name,
        state="different" if other else "same",
        note=note,
        differences=[
            SettingDifference(label=LABELS[k], gear=_shown(k, getattr(setup, k)), device=_shown(k, values[k]) or "")
            for k in other
        ],
        values=values,
        ask=bool(other) and ws.settings().devices_kept.get(part) != values,
    )


def _keys(ws: Workspace, setup: Setup) -> DeviceSource | None:
    try:
        pad = sayo.read()
    except sayo.Unreadable as exc:
        return DeviceSource(part="keys", name="SayoDevice", state="unreadable", note=str(exc))
    if pad is None:
        return None
    each = [
        _source(
            ws,
            setup,
            "keys",
            pad.name,
            {
                "keyboard": "sayo",
                "sayo_stroke_mm": k.stroke,
                "sayo_trigger_mm": k.trigger,
                "sayo_release_mm": k.release,
                "sayo_rt": k.rt,
                "sayo_rt_trigger_mm": k.rt_trigger,
                "sayo_rt_release_mm": k.rt_release,
                "sayo_full_stroke": k.full_stroke,
                "sayo_rt_upper_mm": k.rt_upper,
                "sayo_rt_lower_mm": k.rt_lower,
            },
        )
        for k in pad.keys
    ]
    # Gear has one set of values: the key it was filled in from, else the first
    at = next((i for i, s in enumerate(each) if s.state == "same"), 0)
    if any(k != pad.keys[0] for k in pad.keys):
        each[at].note = f"Its keys are set differently. These are the values of key {at + 1}, counted from the left."
    return each[at]


def _tablet(ws: Workspace, setup: Setup, lazer: osu_input.LazerInput) -> DeviceSource | None:
    path = osu_input.otd_file()
    areas = osu_input.otd_areas(path) if path else []
    driver = setup.tablet_driver if setup.client == "lazer" else "otd"
    if driver is None:  # not chosen: the one in use
        builtin = lazer.area is not None and lazer.tablet_on
        driver = "lazer" if lazer.area and not (areas and (osu_input.otd_running() or not builtin)) else "otd"
        if not areas and not lazer.area:
            return None
    if driver == "lazer":
        if lazer.area is None:
            return DeviceSource(
                part="tablet", name=LAZER, state="unreadable", note="osu!lazer has no tablet area saved yet."
            )
        return _source(ws, setup, "tablet", LAZER, _area_values(lazer.area))
    if not areas:
        chosen = setup.client == "lazer" and setup.tablet_driver == "otd"
        why = "It has no tablet area saved on this computer."
        return DeviceSource(part="tablet", name=OTD, state="unreadable", note=why) if chosen or path else None
    # a profile stays for every tablet ever plugged in: the one Gear was filled in from, else the one lazer names
    each = [_source(ws, setup, "tablet", OTD, _area_values(a)) for a in areas]
    known = lazer.area.tablet if lazer.area else ""
    at = next((i for i, s in enumerate(each) if s.state == "same"), None)
    if at is None:
        at = next((i for i, a in enumerate(areas) if known and a.tablet == known), 0)
    if len(areas) > 1:
        each[at].note = f"It knows more than one tablet. This is the area of your {areas[at].tablet}."
    return each[at]


def _area_values(a: osu_input.Area) -> dict:
    return {
        "area_w_mm": round(a.w, 2),
        "area_h_mm": round(a.h, 2),
        "area_x_mm": round(a.x, 2),
        "area_y_mm": round(a.y, 2),
        "area_rotation": round(a.rotation, 2),
        "tablet_w_mm": a.tablet_w and round(a.tablet_w, 2),
        "tablet_h_mm": a.tablet_h and round(a.tablet_h, 2),
    }


def _mouse(ws: Workspace, setup: Setup, root: Path | None, lazer: osu_input.LazerInput) -> DeviceSource | None:
    if root is None:
        return None
    if setup.client == "stable":
        sens = osu_input.stable_sensitivity(root)
        return _source(ws, setup, "mouse", STABLE, {"ingame_sens": round(sens, 2)}) if sens else None
    if not lazer.sensitivity:
        return None
    if not lazer.raw_mouse:
        why = "High precision mouse is off in osu!lazer, so it doesn't use its sensitivity."
        return DeviceSource(part="mouse", name=LAZER, state="unreadable", note=why)
    return _source(ws, setup, "mouse", LAZER, {"ingame_sens": round(lazer.sensitivity, 2)})


def check(ws: Workspace) -> DeviceCheck:
    setup = ws.setup()
    root = next((i.root for i in ws.installs() if i.kind == setup.client), None)
    lazer = osu_input.lazer_input(root) if root and setup.client == "lazer" else osu_input.LazerInput()
    aim = _mouse(ws, setup, root, lazer) if setup.device == "mouse" else _tablet(ws, setup, lazer)
    return DeviceCheck(sources=[s for s in (_keys(ws, setup), aim) if s])


def keep(ws: Workspace, parts: Sequence[str]) -> DeviceCheck:
    kept = {s.part: s.values for s in check(ws).sources if s.part in parts and s.state == "different"}
    ws.update_settings(devices_kept=ws.settings().devices_kept | kept)
    return check(ws)
