from __future__ import annotations

from pydantic import BaseModel, Field, field_validator

POOL_NAME_MAX = 60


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


class PoolDraftRow(BaseModel):
    id: int
    map: PoolMap
    diff: int = Field(0, ge=0, description="Index of the picked difficulty in ``map.difficulties``.")
    slot: str | None = Field(None, description='The picked slot ("NM 1", "TB 1"), or none yet.', max_length=16)


class PoolDraft(BaseModel):
    """The pool open on the Map Pool Practice page (``map_pool_draft.json`` in the data folder): the page opens it
    again after a reload or a restart. No rows: the upload view."""

    rows: list[PoolDraftRow] = Field(default_factory=list)
    next_id: int = Field(1, ge=1, description="The id the next map added gets.")
    pool_id: str | None = Field(None, description="The saved pool it was opened from or saved as: saving updates it.")
    pool_name: str | None = Field(None, max_length=POOL_NAME_MAX)


class SavedPoolSummary(BaseModel):
    """A saved pool in the Map Pools list."""

    id: str
    name: str


class SavePool(BaseModel):
    """A pool to save: its name, its maps and each map's difficulty and slot."""

    name: str = Field(min_length=1, max_length=POOL_NAME_MAX)
    rows: list[PoolDraftRow]
    next_id: int = Field(1, ge=1)

    @field_validator("name")
    @classmethod
    def _named(cls, name: str) -> str:
        name = name.strip()
        if not name:
            raise ValueError("Type a name first.")
        return name


class SavedPool(SavePool):
    """A saved pool (``map_pools.json`` in the data folder)."""

    id: str


class PoolFiles(BaseModel):
    maps: list[PoolMap]
    skipped: list[str] = Field(description="Names of the files no map could be read from.")
