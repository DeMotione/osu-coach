from __future__ import annotations

from dataclasses import asdict
from typing import Literal

from pydantic import BaseModel, Field, ValidationError, field_validator

from osu_coach.domain.player.setup import Setup


class SetupModel(BaseModel):
    """The player's setup: makes the tips concrete (tablet area, sensitivity, keyboard / SayoDevice). The limits are
    what a device can have (#213); a 0 where nothing works at 0 means unknown."""

    device: Literal["tablet", "mouse"] = "tablet"
    handedness: Literal["right", "left"] = "right"
    client: Literal["stable", "lazer"] = "stable"
    area_w_mm: float | None = Field(None, ge=1, le=500)
    area_h_mm: float | None = Field(None, ge=1, le=500)
    area_x_mm: float | None = Field(None, ge=0, le=500, description="Area centre (OpenTabletDriver X).")
    area_y_mm: float | None = Field(None, ge=0, le=500, description="Area centre (OpenTabletDriver Y).")
    area_rotation: float | None = Field(
        None, ge=0, le=360, description="How far the area is turned on the tablet, degrees, as its driver has it."
    )
    tablet_driver: Literal["otd", "lazer"] | None = Field(
        None,
        description="Whose tablet area counts for a lazer player: OpenTabletDriver's or lazer's own. Null: whichever is "
        "in use.",
    )
    tablet_w_mm: float | None = Field(None, ge=10, le=600, description="The tablet's whole active area, width.")
    tablet_h_mm: float | None = Field(None, ge=10, le=600, description="The tablet's whole active area, height.")
    screen_w_px: int = Field(1920, ge=640, le=7680)
    screen_h_px: int = Field(1080, ge=480, le=4320)
    mouse_dpi: int | None = Field(None, ge=50, le=50000)
    ingame_sens: float | None = Field(None, ge=0.1, le=10)
    keyboard: Literal["standard", "rapid_trigger", "sayo"] = "standard"
    actuation_mm: float | None = Field(None, ge=0.01, le=4)
    rt_press_mm: float | None = Field(None, ge=0.01, le=2)
    rt_release_mm: float | None = Field(None, ge=0.01, le=2)
    sayo_stroke_mm: float | None = Field(None, ge=0.5, le=6)
    sayo_trigger_mm: float | None = Field(None, ge=0.01, le=6)
    sayo_release_mm: float | None = Field(None, ge=0, le=6)
    sayo_rt: bool | None = None
    sayo_rt_trigger_mm: float | None = Field(None, ge=0.01, le=6)
    sayo_rt_release_mm: float | None = Field(None, ge=0.01, le=6)
    sayo_full_stroke: bool | None = None
    sayo_rt_upper_mm: float | None = Field(None, ge=0, le=6)
    sayo_rt_lower_mm: float | None = Field(None, ge=0.01, le=6)

    @field_validator(
        "area_w_mm",
        "area_h_mm",
        "tablet_w_mm",
        "tablet_h_mm",
        "mouse_dpi",
        "ingame_sens",
        "actuation_mm",
        "rt_press_mm",
        "rt_release_mm",
        "sayo_stroke_mm",
        "sayo_trigger_mm",
        "sayo_rt_trigger_mm",
        "sayo_rt_release_mm",
        "sayo_rt_lower_mm",
        mode="before",
    )
    @classmethod
    def _zero_is_unknown(cls, v):
        return None if isinstance(v, (int, float)) and v == 0 else v


# ------------------------------------------------------------------ tips & setup
def setup_model(setup: Setup) -> SetupModel:
    values = asdict(setup)
    try:
        return SetupModel.model_validate(values)
    except ValidationError as exc:  # a value no device can have in an old settings file: to be entered again (#213)
        wrong = {e["loc"][0] for e in exc.errors() if e["loc"]}
        return SetupModel.model_validate({k: v for k, v in values.items() if k not in wrong})
