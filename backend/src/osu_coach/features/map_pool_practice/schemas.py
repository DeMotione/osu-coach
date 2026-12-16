from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, field_validator

from osu_coach.common.maps import MapRow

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
    image: str | None = Field(
        None,
        description="The difficulty's background image, served at ``GET /api/map-pool/images/{image}``; none: the "
        "file names none, or it wasn't in the .osz (a single .osu: in the scanned osu!stable Songs folder).",
    )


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


class SimilarRequest(BaseModel):
    """The tournament map to train, with its slot's mod: its numbers after the mod (as the pool table shows them)."""

    mod: Literal["NM", "HR", "HD", "DT", "FM", "TB"] = Field(description="The slot's mod; FM and TB play as NM.")
    stars: float = Field(gt=0, description="Stars with the mod.")
    bpm: float = Field(gt=0, description="BPM with the mod.")
    ar: float = Field(ge=0, le=11, description="AR with the mod.")
    md5s: list[str] = Field(default_factory=list, description="Its difficulties: never suggested as similar to itself.")
    md5: str | None = Field(None, description="The difficulty picked: its patterns are measured from its kept .osu.")
    rates: tuple[float, float] | None = Field(
        None,
        description="A DT slot's speeds to look at (lowest, highest; 1.10–2.00): lazer's DT with a custom speed. Each "
        "map is listed once, at its best speed. None, another slot or osu!stable: 1.5× only.",
    )

    @field_validator("rates")
    @classmethod
    def _rates(cls, rates: tuple[float, float] | None) -> tuple[float, float] | None:
        if rates is not None and not 1.1 - 1e-9 <= rates[0] <= rates[1] <= 2.0 + 1e-9:
            raise ValueError("Speeds must be from 1.10 to 2.00, the lowest first.")
        return rates


class SimilarMaps(BaseModel):
    """Maps of the bundled pool that play like the map to train, in its slot's mod, best first: Similar Maps
    (``maps``) and Learning Fundamentals' two steps, the same patterns made easier."""

    maps: list[MapRow]
    step1: list[MapRow] = Field(
        default_factory=list,
        description="Step 1: easier patterns, same approach rate (lower stars, about the same BPM).",
    )
    step2: list[MapRow] = Field(
        default_factory=list, description="Step 2: easier patterns, lower BPM (the same patterns and AR, slower)."
    )
    comfort: float = Field(description="The comfort level the skill demands are measured from.")
    has_profile: bool = Field(description="Ranked by your skill ratings too (else by closeness only).")
    patterns: bool = Field(
        description="The map's patterns were compared (false: its .osu isn't kept, e.g. a pool read before they "
        "were; add its file again)."
    )
    kind: list[str] = Field(
        default_factory=list, description="What the map is made of: streams, bursts, jumps, sliders."
    )
    skill: str | None = Field(None, description="The skill the map is about: the Skill demand column's.")
    adjusted: list[Literal["similar", "step1", "step2"]] = Field(
        default_factory=list,
        description="The lists no map at the map's AR fitted: theirs are maps of any AR with its patterns, played with "
        "osu!lazer's Difficulty Adjust (mod DA) set to its AR. Only for lazer players.",
    )
