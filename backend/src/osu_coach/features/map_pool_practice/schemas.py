from __future__ import annotations

from pydantic import BaseModel, Field


class PoolStars(BaseModel):
    """The difficulty's star rating with each slot's mod (FM and TB play as no mod); ``null``: it couldn't be
    calculated."""

    nm: float | None
    hr: float | None
    hd: float | None
    dt: float | None


class PoolDifficulty(BaseModel):
    md5: str = Field(description="MD5 of the .osu file: the same difficulty is not added twice.")
    name: str = Field(description="The difficulty's name ([Version]).")
    bpm: float = Field(description="BPM of the longest part of the map, without mods.")
    ar: float = Field(description="Approach rate without mods (the overall difficulty on old maps without one).")
    length: float = Field(description="Seconds from the first object to the end of the last, without mods.")
    stars: PoolStars


class PoolMap(BaseModel):
    """One .osu file, or one .osz with all its osu!standard difficulties, hardest first."""

    artist: str
    title: str
    difficulties: list[PoolDifficulty]


class PoolFiles(BaseModel):
    maps: list[PoolMap]
    skipped: list[str] = Field(description="Names of the files no map could be read from.")
