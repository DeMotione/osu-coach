from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from osu_coach.common.schemas import Request


class SkinEntry(BaseModel):
    ref: str = Field(description="Names the skin in `PUT /api/skins/chosen`.")
    name: str
    source: Literal["stable", "lazer", "file"] = Field(
        description="stable: osu!stable's Skins folder; lazer: exported in osu!lazer; file: an .osk added here."
    )
    imported: bool = Field(description="Whether it was imported already (choosing it is then instant).")
    in_use: bool = Field(description="The skin osu!stable is set to.")


class SkinList(BaseModel):
    chosen: str | None = Field(
        description="The `ref` of the skin the replay player draws with; null: osu! coach's own look."
    )
    skins: list[SkinEntry]


class SkinChoice(Request):
    ref: str | None = Field(description="A `ref` of `GET /api/skins`; null: osu! coach's own look.")


class SkinElement(BaseModel):
    url: str = Field(description="Where the image is served.")
    scale: int = Field(description="2 for an @2x image (drawn at half its size).")


class SkinIni(BaseModel):
    combo_colours: list[list[int]] = Field(description="RGB, 0–255.")
    slider_border: list[int]
    slider_track: list[int] | None = Field(description="null: the combo colour, darkened.")
    slider_ball: list[int] | None
    allow_slider_ball_tint: bool
    cursor_expand: bool
    cursor_rotate: bool
    cursor_centre: bool
    overlay_above_number: bool
    hit_circle_overlap: int


class Skin(BaseModel):
    """A skin to draw with: its images by element (hitcircle, approachcircle, default-0 … default-9, cursor …) and
    what its skin.ini says."""

    ref: str
    name: str
    ini: SkinIni
    elements: dict[str, SkinElement]
