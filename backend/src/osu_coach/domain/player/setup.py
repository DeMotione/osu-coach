"""The player's setup (device, tablet area, sensitivity, keyboard) as entered in the app; the tips engine reads it."""

from __future__ import annotations

import math
from collections.abc import Mapping
from dataclasses import dataclass


@dataclass
class Setup:
    device: str = "tablet"  # tablet | mouse
    handedness: str = "right"  # right | left
    area_w_mm: float | None = None
    area_h_mm: float | None = None
    area_x_mm: float | None = None  # area centre on the tablet (OpenTabletDriver X / Y)
    area_y_mm: float | None = None
    area_rotation: float | None = None  # degrees, as the tablet driver has it (None: not turned)
    tablet_driver: str | None = None  # otd | lazer: whose area counts; None = whichever is in use
    tablet_w_mm: float | None = None  # the tablet's whole active area (the heat map draws the area on it, #199)
    tablet_h_mm: float | None = None
    screen_w_px: int = 1920
    screen_h_px: int = 1080
    mouse_dpi: int | None = None
    ingame_sens: float | None = None  # osu! sensitivity multiplier
    keyboard: str = "standard"  # standard | rapid_trigger | sayo
    actuation_mm: float | None = None
    rt_press_mm: float | None = None
    rt_release_mm: float | None = None
    # SayoDevice keypad (names as in its web configurator); None = not entered
    sayo_stroke_mm: float | None = None
    sayo_trigger_mm: float | None = None
    sayo_release_mm: float | None = None
    sayo_rt: bool | None = None
    sayo_rt_trigger_mm: float | None = None
    sayo_rt_release_mm: float | None = None
    sayo_full_stroke: bool | None = None
    sayo_rt_upper_mm: float | None = None
    sayo_rt_lower_mm: float | None = None
    client: str = "stable"  # stable | lazer


# The settings each group of setup checks reads. Once one of them is changed on the device, the group's checks wait for
# plays made with the new value (#131). The audio offset is set in osu!, not here, so its check reads every play.
CHECKED_BY = {
    "aim": (
        "device", "area_w_mm", "area_h_mm", "area_x_mm", "area_y_mm", "area_rotation", "screen_w_px", "screen_h_px", "mouse_dpi",
        "ingame_sens",
    ),
    "keys": (
        "keyboard", "actuation_mm", "rt_press_mm", "rt_release_mm", "sayo_stroke_mm", "sayo_trigger_mm",
        "sayo_release_mm", "sayo_rt", "sayo_rt_trigger_mm", "sayo_rt_release_mm", "sayo_full_stroke",
        "sayo_rt_upper_mm", "sayo_rt_lower_mm",
    ),
}  # fmt: skip


def key_problems(s: Setup) -> list[str]:
    """Why the SayoDevice settings of ``s`` can't work together, a sentence each (#213); none: they can, as far as
    they are entered. Every depth is measured from the top of the key. Only what is in use counts: the rapid trigger
    values while RT Mode is on (it is until switched off), the bounds while Full Stroke is off too. The web app says
    the same as it is typed (``keyProblems`` in frontend/src/lib/keyDepth.ts): change both."""
    if s.keyboard != "sayo":
        return []
    rt = s.sayo_rt is not False
    bounds = rt and not s.sayo_full_stroke
    used = {"Trigger": s.sayo_trigger_mm, "Release": s.sayo_release_mm}
    if rt:
        used |= {"RT Trigger": s.sayo_rt_trigger_mm, "RT Release": s.sayo_rt_release_mm}
    if bounds:
        used |= {"RT Upper Bound": s.sayo_rt_upper_mm, "RT Lower Bound": s.sayo_rt_lower_mm}
    stroke = s.sayo_stroke_mm
    out = [f"{n} can't be more than the Stroke." for n, v in used.items() if stroke and v is not None and v > stroke]

    def over(a: float | None, b: float | None) -> bool:
        return a is not None and b is not None and a > b

    if over(s.sayo_release_mm, s.sayo_trigger_mm):
        out.append("Release can't be deeper than Trigger.")
    if rt and over(s.sayo_rt_trigger_mm, s.sayo_rt_release_mm):
        out.append("RT Trigger can't be more than RT Release.")
    upper, lower = s.sayo_rt_upper_mm, s.sayo_rt_lower_mm
    if bounds and upper is not None and lower is not None and lower <= upper:
        out.append("RT Lower Bound must be deeper than RT Upper Bound.")
    return out


def same_keys(a: Setup, b: Setup) -> bool:
    """Whether both have the same key settings."""
    return all(getattr(a, n) == getattr(b, n) for n in CHECKED_BY["keys"])


def _replaced(old: object, new: object) -> bool:
    return old is not None and new is not None and old != new


def changed_groups(old: Setup, new: Setup) -> set[str]:
    """The groups of settings (:data:`CHECKED_BY`) changed on the device between two saves: a value replaced by
    another. A value entered where there was none, or cleared, describes the setup; it doesn't change it."""
    return {g for g, names in CHECKED_BY.items() if any(_replaced(getattr(old, n), getattr(new, n)) for n in names)}


# ---------------------------------------------------------------- the setup next to the devices themselves
SAME_WITHIN = {"sayo": 0.0005, "area": 0.05, "tablet": 0.05, "ingame": 0.005}  # mm, degrees: what rounding leaves


def _used(name: str, found: Mapping[str, object]) -> bool:
    """Whether the device uses the setting: the rapid trigger values with RT Mode on, its bounds without Full Stroke."""
    if name in ("sayo_rt_upper_mm", "sayo_rt_lower_mm"):
        return bool(found.get("sayo_rt")) and not found.get("sayo_full_stroke")
    if name in ("sayo_rt_trigger_mm", "sayo_rt_release_mm", "sayo_full_stroke"):
        return bool(found.get("sayo_rt"))
    return True


def differing(s: Setup, found: Mapping[str, object]) -> list[str]:
    """The settings of ``found`` (as a device or its driver has them) that ``s`` has otherwise, among those the device
    uses. Not entered counts as other, but for a switch (off; RT Mode on) and the rotation (none)."""
    out = []
    for name, there in found.items():
        here = getattr(s, name)
        if not _used(name, found):
            continue
        if name == "sayo_rt":
            same = (here is not False) == there
        elif name == "sayo_full_stroke":
            same = bool(here) == there
        elif name == "area_rotation":
            turn = abs(float(here or 0) - float(there)) % 360  # type: ignore[arg-type]
            same = min(turn, 360 - turn) <= SAME_WITHIN["area"]
        elif isinstance(there, (int, float)) and here is not None:
            same = abs(here - there) <= SAME_WITHIN[name.partition("_")[0]] + 1e-9
        else:
            same = here == there
        if not same:
            out.append(name)
    return out


def on_tablet(dx: float, dy: float, rotation: float | None) -> tuple[float, float]:
    """A movement on the screen (right, down) in the tablet's own X / Y, for an area turned by ``rotation`` degrees."""
    a = math.radians(rotation or 0)
    return dx * math.cos(a) - dy * math.sin(a), dx * math.sin(a) + dy * math.cos(a)
