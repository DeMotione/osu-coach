"""Responses of the analysis pages. Rates and shares are fractions (0–1) unless the name says ``pct`` or the field description says %; ``null`` = not enough data."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from osu_coach.common.maps import MapRow


# ------------------------------------------------------------------ summary and replays
class ProfileSummary(BaseModel):
    player_label: str
    replay_set: Literal["all", "best"]
    replays: int
    notes: int
    level_stars: float | None


class AnalysedReplay(BaseModel):
    key: str
    played_at: str | None = Field(description="ISO 8601, UTC.")
    map: str
    mods: str
    stars: float | None
    weight: float = Field(description="How much the play counts (difficulty weighting), 0–1.")
    accuracy: float | None
    misses: int | None
    combo: int | None
    ur: float | None
    sim_agreement: float | None = Field(description="Re-simulated judgements matching the replay, 0–1.")
    path: str
    beatmap_md5: str | None


# ------------------------------------------------------------------ overview
class LevelWeight(BaseModel):
    stars_off: float
    weight: float


class LevelInfo(BaseModel):
    stars: float | None = Field(description="The level used for the weighting (detected or set by hand).")
    detected: float | None
    override: bool
    recent_n: int
    band: float
    sigma: float
    weights: list[LevelWeight]
    replays: int
    weighted_replays: float


class OverviewKpis(BaseModel):
    play_minutes: float | None
    comfort_stars: float | None
    misses_per_100: float | None
    accuracy: float | None


class SkillScore(BaseModel):
    key: str
    label: str
    score: float | None
    score_text: str = Field(description="The score as shown, or why there is none.")
    low_data: bool
    too_few_misses: bool
    n: int = Field(
        description="How much the score is measured on: hit single notes for accuracy, map and mod setups for the "
        "other skills; 0 without data."
    )
    facts: list[str] = Field(description="The player's own numbers behind the score.")
    needs: str | None = Field(description="Without a score: what to play to get one. null when it can't be said.")
    at_least: float | None = Field(
        description="Without a score because nothing played was demanding enough (and nearly all of it was held): "
        "the score that much shows, a lower bound (0–100). null otherwise."
    )
    stars: float | None = Field(
        None,
        description="Star-Scale IRT: the map star rating the skill holds up on (about 2 in 100 of its notes failed there; accuracy: 90% 300s); untested: at least this.",
    )
    stars_low: float | None = Field(None, description="Star-Scale IRT: the low end of its 90% range.")
    stars_high: float | None = Field(None, description="Star-Scale IRT: the high end (null: open, untested).")
    state: str | None = Field(
        None, description="Star-Scale IRT: measured | provisional | untested | not_enough_data | failed."
    )
    natural: float | None = Field(None, description="Star-Scale IRT: the ability in natural units (natural_unit).")
    natural_unit: str | None = None


class CompareSkill(BaseModel):
    key: str
    score: float | None = Field(
        description="The comfort-level score on typical maps of this star rating, 0–100: lower on harder maps, by "
        "how much more they demand of the skill. null without a comfort-level score."
    )
    change: float | None = Field(description="This score minus the comfort-level score (points).")
    at_least: float | None = Field(
        None, description="Without a score: the skill is at least this good on these maps (untested, 0–100)."
    )
    demand: float | None = Field(
        description="How many times what typical maps of the comfort level demand of the skill (1.25 = 25% more)."
    )
    maps: int | None = Field(
        description="Consistency only (measured on the player's maps of this star rating, not moved from the comfort "
        "level): how many different maps it is measured on. null for the other skills."
    )
    needs: str | None = Field(description="Consistency without a score here: what to play to get one.")


class CompareTarget(BaseModel):
    stars: float = Field(description="The star rating compared with.")
    comfort: bool = Field(description="Whether this is the comfort level.")
    locked: bool = Field(
        description="More than `max_gap` stars above the comfort level: too far to compare, so no skills or chance."
    )
    skills: list[CompareSkill]
    weakest: str | None = Field(description="Key of the skill with the lowest score here.")
    pass_chance: float | None = Field(
        description="Chance to pass a typical map of this star rating cleanly (completed, at most 2 misses per 100 "
        "notes, as for the comfort level), 0–1."
    )


class StarCompare(BaseModel):
    comfort: float | None = Field(description="The comfort level (★) the scores are moved from.")
    max_gap: float = Field(description="Star ratings more than this above the comfort level are locked (★).")
    targets: list[CompareTarget] = Field(description="The star ratings to compare with, easiest first.")
    default_target: float | None = Field(description="The star rating shown first: the comfort level.")


class StaminaPoint(BaseModel):
    seconds: float
    bpm: float
    typical: float | None


class MissCause(BaseModel):
    cause: str
    share: float
    misses: int = Field(description="Unweighted count.")


class AimSplit(BaseModel):
    fast_ratio: float = Field(description="Misses on fast patterns vs expected (1.0 = as expected).")
    normal_ratio: float = Field(description="Misses on normal-speed jumps and notes vs expected.")


class Overview(BaseModel):
    level: LevelInfo
    kpis: OverviewKpis
    skills: list[SkillScore]
    few_data: list[str] = Field(description="Skills measured on few maps or notes.")
    compare: StarCompare
    stamina: list[StaminaPoint] = Field(description="Tempo kept per duration (empty without a stamina score).")
    sliders_scored: bool
    strengths: list[str]
    weaknesses: list[str]
    miss_causes: list[MissCause]
    aim_split: AimSplit | None
    sim_exact_share: float | None
    sim_agreement: float | None
    engine: str = Field("comfort", description="The rating engine that made the skill scores (comfort | irt).")
    engine_label: str = Field("Comfort Score", description="Its name to show.")


# ------------------------------------------------------------------ aim
class AimKpis(BaseModel):
    jump_miss_rate: float | None
    near_miss_share: float | None
    jump_along_pct: float | None = Field(description="Median over(+)/undershoot along the jump, % of its length.")


class WorstQuadrant(BaseModel):
    quadrant: str
    miss_rate: float
    rest_miss_rate: float
    relative_risk: float | None
    significant: bool


class QuadrantCell(BaseModel):
    quadrant: str
    miss_rate: float | None
    misses: float
    objects: float


class AimHeatLeftOut(BaseModel):
    """What the map of misses doesn't count, and why."""

    stream_notes: int = Field(
        description="Notes of a tight burst or stream (circles overlapping) after its first: missing them is the "
        "tapping. A spaced stream's notes count: the cursor travels to each."
    )
    tapping_misses: int = Field(
        description="Misses of the tapping (early, late, notelock, no press with the cursor on the note): "
        "their notes count as not missed."
    )
    hard_plays: int = Field(description="Plays more than `above_level` ★ above the player's level: not counted.")


class AimHeat(BaseModel):
    """Where on the playfield you miss clearly more than usual (#199). Each miss counted is measured at its own
    position (osu!px of the 512 × 384 playfield as you saw it, HR / Mirror included) against the notes around it:
    only the misses of spots missed clearly and surely more than your average come with it, with their heat."""

    kind: Literal["misses", "slider_ends"]
    average: float | None = Field(description="Your miss rate over the notes counted (0–1), weighted by play.")
    notes: int = Field(description="Notes (or slider ends whose slider's head was hit) counted, not weighted.")
    misses: int = Field(description="Misses counted.")
    plays: int = Field(description="Plays counted.")
    level: float | None = Field(description="Your level (★) the plays are weighed against.")
    above_level: float = Field(description="★ above your level from which a play doesn't count.")
    left_out: AimHeatLeftOut
    x: list[float] = Field(description="The misses of the hot spots: x (osu!px).")
    y: list[float] = Field(description="Their y (osu!px, down).")
    heat: list[float] = Field(
        description="How hot each one's spot is (0–1): how much worse than usual, and how surely."
    )
    ratio: list[float] = Field(description="Each one's spot: its miss rate / your average.")


class AimedWrong(BaseModel):
    """The jumps missed one way (past the note, or short of it), and the movements missed that way clearly more than
    usual: one entry per miss of theirs, at where the note was from where the cursor started."""

    average: float | None = Field(description="The share of your jumps missed this way (0–1), weighted by play.")
    misses: int = Field(description="Jumps missed this way.")
    x: list[float] = Field(description="The misses of the hot movements: osu!px to the right of the start.")
    y: list[float] = Field(description="Their osu!px below the start.")
    heat: list[float] = Field(description="How hot each one's movement is (0–1): how much worse, and how surely.")
    ratio: list[float] = Field(description="Each one's movement: its share missed this way / your average.")
    landed_x: list[float] = Field(
        default_factory=list,
        description="Where the clicks missed this way landed (a random sample of many): circle radii right of the note.",
    )
    landed_y: list[float] = Field(default_factory=list, description="Their circle radii below the note.")


class AimOverUnder(BaseModel):
    """Which jumps you overaim (your click lands past the note) and which you underaim (short of it), by the movement
    from where your cursor started (#199): as you saw them, HR / Mirror included."""

    jumps: int = Field(description="Jumps counted (1+ circle widths from the previous note), not weighted.")
    misses: int = Field(description="Of them missed by aim.")
    beside: int = Field(description="Of the misses: landed more to the note's side than past or short of it.")
    plays: int = Field(description="Plays counted.")
    level: float | None = Field(description="Your level (★) the plays are weighed against.")
    above_level: float = Field(description="★ above your level from which a play doesn't count.")
    hard_plays: int = Field(description="Plays more than `above_level` ★ above the player's level: not counted.")
    over: AimedWrong
    under: AimedWrong


class DirectionRow(BaseModel):
    direction: str
    angle: int = Field(description="Degrees, counter-clockwise from 'right'.")
    miss_rate: float | None
    objects: float


class DistanceRow(BaseModel):
    bin: str = Field(description="Distance from the previous note, circle diameters.")
    miss_rate: float | None
    objects: float
    along: float | None = Field(description="Over(+)/undershoot in circle radii.")


class AngleRow(BaseModel):
    bin: str
    objects: float
    miss_rate: float | None


class AimPage(BaseModel):
    kpis: AimKpis
    worst_quadrant: WorstQuadrant | None
    quadrants: list[QuadrantCell]
    directions: list[DirectionRow]
    distances: list[DistanceRow]
    angles: list[AngleRow]


# ------------------------------------------------------------------ tapping
class TappingKpis(BaseModel):
    ur: float | None
    ur_single: float | None
    ur_streams: float | None
    mean_error: float | None
    three_hundred_rate_single: float | None
    alternation_in_streams: float | None


class TimingHistogram(BaseModel):
    centers: list[float] = Field(description="Bin centres, ms (− early, + late).")
    n300: list[float]
    n100: list[float]
    n50: list[float]
    total: float
    share300: float | None
    share100: float | None
    share50: float | None
    mean: float | None


class StreamPoint(BaseModel):
    x: float = Field(description="Start of the bin, minutes.")
    miss_rate: float | None = Field(description="%")
    ur: float | None
    n: int


class StreamLine(BaseModel):
    key: str = Field(description="'overall' or the band's lowest BPM.")
    points: list[StreamPoint]


class StreamAlong(BaseModel):
    step: float = Field(description="Minutes per point.")
    lines: list[StreamLine]


class StreamsOverTime(BaseModel):
    bands: list[int]
    band_width: int
    notes: int
    map: StreamAlong
    session: StreamAlong


class StreamSpeedRow(BaseModel):
    bpm: int = Field(description="Lowest BPM of the 10-BPM bin.")
    objects: float
    tap_miss_rate: float | None
    speed_aim_rate: float | None
    ur: float | None
    ur_best: float | None
    ur_plays: int
    ur_trend: float | None
    weak: bool


class StreamSpeed(BaseModel):
    rows: list[StreamSpeedRow]
    comfort_bpm: float | None
    limit_bpm: float | None


class FallBehindPoint(BaseModel):
    group: str
    pos: int
    abs_err: float | None
    err: float | None
    miss_rate: float | None
    n: int


class FallBehindSpeedPoint(BaseModel):
    group: str
    pos: int
    rel_err: float | None = Field(description="% of the time between notes.")
    abs_err: float | None
    miss_rate: float | None
    n: int


class FallBehindSpeedGroup(BaseModel):
    group: str
    first: float
    last: float
    notes: int
    rise: float


class MapList(BaseModel):
    min_notes: int
    max_notes: int
    maps: list[MapRow]
    excluded: dict[str, int] = Field(default_factory=dict)


class FallBehind(BaseModel):
    available: bool
    start_note: int | None
    start_seconds: float | None
    bpm: float | None
    base_ms: float | None
    growth_ms: float | None
    last_note: int | None
    comfort_notes: int | None
    practice_notes: list[int] | None = Field(min_length=2, max_length=2, description="[from, to] notes.")
    streams: int
    curves: list[FallBehindPoint]
    by_speed: list[FallBehindSpeedPoint]
    by_speed_groups: list[FallBehindSpeedGroup]
    worst_speed: str | None
    comfortable_maps: MapList | None
    practice_maps: MapList | None


class KeyShare(BaseModel):
    key: str
    share: float


class KeyGroup(BaseModel):
    """The presses on one kind of note: their keys and how long they are held."""

    presses: int = Field(description="Presses counted (no weights).")
    shares: list[KeyShare] = Field(description="Each key's share of these presses (0–1).")
    hold_ms: float | None = Field(description="Median press length, ms real time.")


class KeyUsage(BaseModel):
    """Key presses on bursts and streams (3+ notes in a row) apart from the rest (#156): alternating matters only in
    streams; elsewhere single tap, alternate or anything else is the player's choice."""

    streams: KeyGroup
    other: KeyGroup
    chatter_per_1000: float | None


class TappingPage(BaseModel):
    kpis: TappingKpis
    timing: TimingHistogram
    streams_over_time: StreamsOverTime | None
    stream_speed: StreamSpeed | None
    fall_behind: FallBehind
    keys: KeyUsage


# ------------------------------------------------------------------ sliders & reading
class SliderKpis(BaseModel):
    sliders: int
    head_miss_rate: float | None
    break_rate: float | None
    end_miss_rate: float | None


class BreakShare(BaseModel):
    reason: str
    share: float


class ArMissRow(BaseModel):
    ar: str
    miss_rate: float | None
    objects: float


class SliderCell(BaseModel):
    """The sliders of one length and one speed step (plain counts)."""

    length: int = Field(description="Whole circle diameters of slider path; ``length_top`` = that long or longer.")
    speed: int = Field(description="Whole circle diameters per second; ``speed_top`` = that fast or faster.")
    n: int = Field(description="Sliders played.")
    head: int = Field(description="Of them, missed at the head.")
    broke: int = Field(description="Of them, hit at the head but broken later.")


class SliderMisses(BaseModel):
    length_top: int
    speed_top: int
    cells: list[SliderCell] = Field(description="Only the length and speed steps with sliders.")


class HitsByAr(BaseModel):
    ar: float
    n: int
    plays: int
    r300: float
    r100: float
    r50: float
    miss: float


class ReadingKpis(BaseModel):
    dense_miss_rate: float | None
    dense_threshold: float | None
    sparse_miss_rate: float | None
    miss_after_miss_ratio: float | None
    end_miss_share: float | None
    end_object_share: float | None


class SlidersReadingPage(BaseModel):
    kpis: SliderKpis
    breaks: list[BreakShare]
    ar_misses: list[ArMissRow]
    slider_misses: SliderMisses | None = Field(description="null with too few sliders.")
    hits_by_ar: list[HitsByAr]
    reading: ReadingKpis
