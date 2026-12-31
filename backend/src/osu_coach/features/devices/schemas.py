from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from osu_coach.common.schemas import Request

Part = Literal["keys", "tablet", "mouse"]


class SettingDifference(BaseModel):
    label: str = Field(description="The setting, named as in Gear.")
    gear: str | None = Field(description="What Gear has; null: not entered.")
    device: str = Field(description="What the device has.")


class DeviceSource(BaseModel):
    """One device (or the driver that sets it) and how the setup compares with it."""

    part: Part
    name: str = Field(description="Where the values were read: SayoDevice O3C, OpenTabletDriver, osu!lazer, ...")
    state: Literal["same", "different", "unreadable"]
    note: str | None = Field(None, description="What to know about the values, or why they can't be read.")
    differences: list[SettingDifference] = []
    values: dict[str, bool | float | str] = Field(
        {}, description="The device's settings as fields of the setup: save them with PUT /api/setup."
    )
    ask: bool = Field(False, description="Different, and the player hasn't chosen to keep Gear next to these values.")


class DeviceCheck(BaseModel):
    """Every device found; one that isn't there is left out."""

    sources: list[DeviceSource]


class KeepGear(Request):
    parts: list[Part] = Field(max_length=3, description="The devices whose values aren't to be asked about again.")
