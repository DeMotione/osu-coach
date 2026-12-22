"""Detailed Map Analysis: one play on its own."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from osu_coach.common.clicks import Clicks
from osu_coach.common.jobs import JobBase
from osu_coach.common.schemas import Request


class CheckReplay(BaseModel):
    path: str
    played_at: str | None
    player: str
    map: str
    mods: str
    rate: float = Field(1.0, description="The speed: DT's 1.5, a custom lazer speed, HT's 0.75, else 1.")
    accuracy: float | None
    beatmap_md5: str | None
    analysable: bool
    reason: str | None = Field(description="Why it can't be checked.")


class CheckList(BaseModel):
    available: bool = Field(description="False: no osu! install found and nothing scanned or uploaded.")
    replays: list[CheckReplay] = Field(description="Newest first.")
    selected: str | None = Field(description="Path of the replay to show (the one asked for, else the newest).")
    focus_md5: str | None
    only_map: bool


class CheckRequest(Request):
    path: str = Field(min_length=1, max_length=4000)
    online: bool | None = Field(None, description="Download missing beatmaps; null = the download_maps setting.")


class CheckSummary(BaseModel):
    player: str
    played_at: str | None
    map: str
    mods_label: str
    client: str | None
    creator: str | None
    beatmap_id: int | None
    accuracy: float | None
    combo: int | None
    map_combo: int | None
    misses: int
    slider_breaks: int
    stars: float | None
    bpm: float | None
    ur: float | None
    rate: float
    ar: float | None
    od: float | None
    cs: float | None
    hp: float | None
    length_s: float | None
    completed: bool
    sim_exact: bool
    sim_agreement: float | None
    verdict: list[str]


class CheckEvent(BaseModel):
    time: float
    timestamp: str = Field(description="Map time as the osu! editor shows it (mm:ss:mmm).")
    what: str
    reason: str
    reason_label: str
    detail: str
    pattern: str


class SectionReason(BaseModel):
    reason: str
    label: str
    count: int


class PracticeSection(BaseModel):
    start: str
    end: str
    seconds: float
    notes: int
    count: int
    reasons: list[SectionReason]
    pattern: str
    first_event: str
    last_event: str


class TimingMark(BaseModel):
    time: float
    what: str
    label: str


class PlayTiming(BaseModel):
    time: list[float] = Field(description="Map time of every hit, ms.")
    error: list[float] = Field(description="Hit error, ms (− early, + late).")
    result: list[int]
    trend: list[float | None]
    window_300: float | None
    top: float
    length_ms: float
    marks: list[TimingMark] = Field(description="Misses and combo breaks.")


class MapPlay(BaseModel):
    this: bool
    same_settings: bool
    played_at: str | None
    mods_label: str
    settings_label: str
    bpm: float | None
    stars: float | None
    accuracy: float | None
    misses: int | None
    combo: int | None
    ur: float | None
    passed: bool | None
    path: str
    path_exists: bool


class MapPlays(BaseModel):
    first: bool = Field(description="First play of this map in the saved history.")
    settings: str
    same_settings_plays: int
    best_misses: int | None
    best_accuracy: float | None
    is_best: bool | None
    ur_median: float | None
    other_settings: int
    rows: list[MapPlay]


class CheckReport(BaseModel):
    path: str
    summary: CheckSummary
    events: list[CheckEvent]
    sections: list[PracticeSection]
    timing: PlayTiming | None
    map_plays: MapPlays
    clicks_screen: Clicks | None
    clicks_movement: Clicks | None


# ------------------------------------------------------------------ the replay player (#199)
class PlaybackFrames(BaseModel):
    """The cursor frame by frame, one list per field (the same length)."""

    t: list[float] = Field(description="Map time, ms.")
    x: list[float] = Field(description="osu!px, 0–512 (as played: HR / Mirror flips are in the notes, not here).")
    y: list[float] = Field(description="osu!px, 0–384.")
    keys: list[int] = Field(description="The keys held: M1 1, M2 2, K1 4, K2 8 (smoke 16).")


class PlaybackNote(BaseModel):
    kind: Literal["circle", "slider", "spinner"]
    time: float = Field(description="Map time, ms.")
    end_time: float
    x: float = Field(description="osu!px as played (stacked, flipped by HR / Mirror).")
    y: float
    combo: int = Field(description="Its number in its combo, 1 first.")
    colour: int = Field(description="The combo's number in the map, 0 first: the skin's combo colours in turn.")
    spans: int = Field(description="A slider's runs along its path (1 + repeats).")
    path: list[float] = Field(description="A slider's body: x0, y0, x1, y1, … from the head (empty for the rest).")
    result: int = Field(description="300 / 100 / 50 / 0; -1: not judged (the play ended before it).")
    head_hit: bool
    end_hit: bool | None = Field(description="Whether a slider's end was held; null for the rest.")
    error: float | None = Field(
        description="Map ms the note (a slider's head) was hit after its time, negative when early; null when not hit."
    )


class PlaybackMistake(BaseModel):
    time: float = Field(description="Map time, ms: when it happened.")
    kind: Literal["miss", "slider_break", "slider_end"]
    x: float = Field(description="Where: the note, the point of the slider where it broke, or its end (osu!px).")
    y: float
    reason: str = Field(
        description="aim, early, late, no_tap, lost, notelock, spinner; head, follow, released, key_swap; end."
    )
    label: str = Field(description="What happened, in words.")
    timestamp: str = Field(description="Map time as the osu! editor shows it (mm:ss:mmm).")


class Playback(BaseModel):
    """One replay as the replay player draws it: the notes, the cursor and the moments where the play went wrong."""

    radius: float = Field(description="A circle's radius, osu!px.")
    preempt: float = Field(description="ms a note shows before its time.")
    fade_in: float = Field(description="ms a note takes to appear.")
    hidden: bool
    rate: float = Field(description="The play's speed (DT 1.5): map ms per real ms.")
    hit300: float = Field(description="Map ms either side of a note's time that a hit is a 300.")
    hit100: float = Field(description="… a 100.")
    hit50: float = Field(description="… a 50 (later or earlier: a miss).")
    start: float = Field(description="Map time (ms) the player starts at.")
    end: float = Field(description="Map time (ms) the player ends at.")
    frames: PlaybackFrames
    notes: list[PlaybackNote]
    mistakes: list[PlaybackMistake] = Field(description="Misses, slider breaks and missed slider ends, in time order.")
    set_id: int = Field(0, description="The map's beatmap set on osu.ppy.sh (0: unknown).")
    background: bool = Field(
        False, description="The map's background image is on this computer (GET /api/check/background serves it)."
    )
    audio: bool = Field(False, description="The map's music is on this computer (GET /api/check/audio serves it).")
    audio_download: bool = Field(
        False,
        description="The map's music isn't on this computer but may be downloaded (POST /api/check/music); then "
        "GET /api/check/audio serves it.",
    )


class MusicResult(BaseModel):
    found: bool = Field(description="The map's music is here now (GET /api/check/audio serves it).")


class MusicJob(JobBase):
    """The music of a replay's map, downloaded for the replay player (#199)."""

    kind: Literal["map_music"]
    result: MusicResult | None
