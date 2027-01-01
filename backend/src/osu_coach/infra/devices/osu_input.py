"""The tablet area and the mouse sensitivity, from the settings files of OpenTabletDriver, osu!lazer and osu!stable.

* OpenTabletDriver: ``settings.json`` in its data folder, a profile per tablet.
* lazer: ``input.json`` in its data folder, an entry per input handler. Its own tablet driver is
  OpenTabletDriver's, so an area has the same meaning in both: X / Y are its centre on the tablet, and the rotation
  turns it about that centre.
* stable: ``MouseSpeed`` in ``osu!.<user>.cfg``.
"""

from __future__ import annotations

import getpass
import json
import math
import os
import sys
from dataclasses import dataclass
from pathlib import Path

from osu_coach.infra.devices import detection_off
from osu_coach.infra.replays import detect


@dataclass(frozen=True)
class Area:
    """A tablet area as its driver has it (mm, degrees). ``tablet``: the tablet's name; its size when it is known."""

    w: float
    h: float
    x: float
    y: float
    rotation: float
    tablet: str = ""
    tablet_w: float | None = None
    tablet_h: float | None = None


@dataclass(frozen=True)
class LazerInput:
    area: Area | None = None
    tablet_on: bool = False  # lazer's own tablet driver is switched on
    sensitivity: float | None = None
    raw_mouse: bool = True  # "high precision mouse": without it Windows moves the cursor, not the sensitivity


def _json(path: Path) -> dict:
    try:
        v = json.loads(path.read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        return {}
    return v if isinstance(v, dict) else {}


def _dict(v: object) -> dict:
    return v if isinstance(v, dict) else {}


def _num(v: object) -> float | None:
    ok = isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
    return float(v) if ok else None


def _area(w, h, x, y, rotation, **tablet) -> Area | None:
    w, h, x, y = _num(w), _num(h), _num(x), _num(y)
    if not w or not h or w < 0 or h < 0 or x is None or y is None:
        return None
    return Area(w, h, x, y, (_num(rotation) or 0.0) % 360, **tablet)


# ------------------------------------------------------------------ OpenTabletDriver
def otd_file() -> Path | None:
    """OpenTabletDriver's settings on this computer."""
    if detection_off():
        return None
    if os.name == "nt":
        base = os.environ.get("LOCALAPPDATA")
    elif sys.platform == "darwin":
        base = str(Path.home() / "Library/Application Support")
    else:
        base = os.environ.get("XDG_CONFIG_HOME") or str(Path.home() / ".config")
    path = Path(base) / "OpenTabletDriver" / "settings.json" if base else None
    return path if path and path.is_file() else None


def otd_areas(path: Path) -> list[Area]:
    """The area of each tablet OpenTabletDriver has a profile for (those moving the pen like a mouse have none)."""
    out = []
    profiles = _json(path).get("Profiles")
    for p in profiles if isinstance(profiles, list) else []:
        p = _dict(p)
        if "Relative" in str(_dict(p.get("OutputMode")).get("Path")):
            continue
        t = _dict(_dict(p.get("AbsoluteModeSettings")).get("Tablet"))
        area = _area(
            t.get("Width"),
            t.get("Height"),
            t.get("X"),
            t.get("Y"),
            t.get("Rotation"),
            tablet=str(p.get("Tablet") or ""),
        )
        if area:
            out.append(area)
    return out


def otd_running() -> bool:
    return not detection_off() and detect.is_open(lambda n: n.startswith("opentabletdrive") or n == "otd-daemon")


# ------------------------------------------------------------------ osu!
def lazer_input(root: Path) -> LazerInput:
    """What lazer's data folder ``root`` says about the tablet and the mouse."""
    handlers = _json(root / "input.json").get("InputHandlers")
    area, tablet_on, sensitivity, raw = None, False, None, True
    for h in handlers if isinstance(handlers, list) else []:
        h = _dict(h)
        kind = str(h.get("$type")).split(",")[0].rsplit(".", 1)[-1]
        if kind == "OpenTabletDriverHandler":
            at, size, tablet = _dict(h.get("AreaOffset")), _dict(h.get("AreaSize")), _dict(h.get("Tablet"))
            full = _dict(tablet.get("Size"))
            area = _area(
                size.get("x"),
                size.get("y"),
                at.get("x"),
                at.get("y"),
                h.get("Rotation"),
                tablet=str(tablet.get("Name") or ""),
                tablet_w=_num(full.get("x")) or None,
                tablet_h=_num(full.get("y")) or None,
            )
            tablet_on = h.get("Enabled") is not False
        elif kind.endswith("MouseHandler"):
            sensitivity, raw = _num(h.get("Sensitivity")), h.get("UseRelativeMode") is not False
    return LazerInput(area, tablet_on, sensitivity, raw)


def stable_sensitivity(root: Path) -> float | None:
    """stable's sensitivity: from this user's settings file, else the one changed last."""
    try:
        files = [p for p in root.glob("osu!.*.cfg") if p.name.lower() != "osu!.cfg"]
        files.sort(key=lambda p: p.stat().st_mtime, reverse=True)
        mine = f"osu!.{getpass.getuser()}.cfg".lower()
        files.sort(key=lambda p: p.name.lower() != mine)
        text = files[0].read_text(encoding="utf-8-sig", errors="replace") if files else ""
    except (OSError, KeyError, ImportError):
        return None
    for line in text.splitlines():
        k, _, v = line.partition("=")
        if k.strip() == "MouseSpeed":
            try:
                return _num(float(v))
            except ValueError:
                return None
    return None
