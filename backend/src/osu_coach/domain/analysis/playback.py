"""A replay as the replay player of Detailed Map Analysis draws it (#199): the notes as they were played (stacked,
flipped by HR / Mirror), the cursor and the keys frame by frame, how each note was judged, and the mistakes to jump to
(misses, slider breaks, missed slider ends)."""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

from osu_coach.domain.analysis.judge import ObjResult, simulate
from osu_coach.domain.analysis.judge_lazer import lazer_mod_settings
from osu_coach.domain.analysis.models import playable
from osu_coach.domain.beatmaps.models import Beatmap, HitObject, PlayableBeatmap
from osu_coach.domain.replays.models import MOD_BITS, Replay

PATH_STEP = 5.0  # osu!px between the points of a slider's drawn body
PATH_POINTS_MAX = 400
FADE_IN_MS = 400.0  # osu!: how long a note takes to appear (shorter at very high AR)
PREEMPT_FAST = 450.0
HIDDEN_FADE_IN = 0.4  # Hidden: a note fades in over this share of its preempt ...
HIDDEN_FADE_OUT = 0.3  # ... and out again over this share


@dataclass(frozen=True, slots=True)
class PlaybackNote:
    """One note as it was played and judged."""

    index: int
    kind: str  # circle | slider | spinner
    time: float  # ms, map time
    end_time: float
    x: float  # osu!px as played (stacked, flipped)
    y: float
    combo: int  # its number in its combo, 1 first
    colour: int  # the combo's number in the map, 0 first: the combo colours are used in turn
    spans: int  # a slider's runs along its path (1 + repeats)
    path: tuple[float, ...]  # a slider's body: x0, y0, x1, y1, ... (head first; empty for the rest)
    result: int  # 300 / 100 / 50 / 0; -1: not judged (the play ended before it)
    head_hit: bool
    end_hit: bool | None  # a slider's end; None for the rest
    error: float | None  # ms (map time) the head was hit after its time (negative: early); None when not hit


@dataclass(frozen=True, slots=True)
class Mistake:
    """A moment worth jumping to: where the play lost combo or accuracy."""

    time: float  # ms, map time: when it happened
    kind: str  # miss | slider_break | slider_end
    index: int  # the note's index in the map
    x: float  # where: the note, the point of the slider where it broke, or its end
    y: float
    reason: str  # the miss reason (aim, early, late, no_tap, lost, notelock, spinner), "head" (a slider's head
    # missed while the slider still scored), the slider break's (follow, released, key_swap), or "end"


@dataclass(frozen=True, slots=True)
class Playback:
    """Everything the player draws, in osu!px and map time (ms)."""

    radius: float  # a circle's radius, osu!px
    preempt: float  # ms a note shows before its time
    fade_in: float  # ms it takes to appear
    hidden: bool
    rate: float  # the play's speed (DT 1.5): map ms per real ms
    hit300: float  # the hit windows (map ms either side of a note's time) of a 300, a 100 and a 50
    hit100: float
    hit50: float
    start: float  # the first and the last moment worth showing
    end: float
    t: np.ndarray  # the frames: time (ms), cursor (osu!px) and the keys held (M1 1, M2 2, K1 4, K2 8)
    x: np.ndarray
    y: np.ndarray
    keys: np.ndarray
    notes: tuple[PlaybackNote, ...]
    mistakes: tuple[Mistake, ...]


def is_hidden(replay: Replay) -> bool:
    return bool(replay.mods & MOD_BITS["HD"]) or "HD" in lazer_mod_settings(replay)


def fade_in(preempt: float, hidden: bool) -> float:
    """How long a note takes to appear (osu!: 400 ms, shorter when it shows for less than 450 ms; Hidden: 40 % of
    its preempt)."""
    return preempt * HIDDEN_FADE_IN if hidden else FADE_IN_MS * min(1.0, preempt / PREEMPT_FAST)


def _path(pb: PlayableBeatmap, o: HitObject) -> tuple[float, ...]:
    if not o.is_slider or o.path is None:
        return ()
    n = int(min(PATH_POINTS_MAX, max(2, math.ceil(o.path.length / PATH_STEP) + 1)))
    out: list[float] = []
    for i in range(n):
        x, y = pb.path_pos(o, i / (n - 1))
        out += (round(x, 1), round(y, 1))
    return tuple(out)


def _mistakes(pb: PlayableBeatmap, o: HitObject, r: ObjResult) -> list[Mistake]:
    if r.result == -1:  # not judged: the play ended before it
        return []
    x, y = pb.pos(o)
    if r.result == 0:
        return [Mistake(o.time, "miss", o.index, x, y, "spinner" if o.is_spinner else (r.miss_reason or "lost"))]
    if not o.is_slider:
        return []
    out = []
    if not r.head_hit:
        out.append(Mistake(o.time, "slider_break", o.index, x, y, "head"))
    if r.broke:
        t = r.break_time if r.break_time is not None else o.time
        bx, by = pb.pos_at(o, t)
        out.append(Mistake(t, "slider_break", o.index, bx, by, r.break_reason or "follow"))
    if r.head_hit and r.end_hit is False:  # as the analysis counts them: a slider whose head missed broke already
        ex, ey = pb.end_pos(o)
        out.append(Mistake(o.end_time, "slider_end", o.index, ex, ey, "end"))
    return out


def playback(replay: Replay, bm: Beatmap) -> Playback:
    """The replay judged on the map as it was played (the same simulation as the analysis)."""
    pb = playable(bm, replay)
    sim = simulate(pb, replay)
    hidden = is_hidden(replay)
    notes: list[PlaybackNote] = []
    mistakes: list[Mistake] = []
    combo, colour = 0, -1
    for o, r in zip(bm.objects, sim.objects, strict=True):
        if o.new_combo or o.is_spinner or colour < 0:
            combo, colour = 0, colour + 1
        combo += 1
        x, y = pb.pos(o)
        notes.append(
            PlaybackNote(
                index=o.index,
                kind=o.kind,
                time=o.time,
                end_time=o.end_time,
                x=round(x, 1),
                y=round(y, 1),
                combo=combo,
                colour=colour,
                spans=o.spans if o.is_slider else 1,
                path=_path(pb, o),
                result=r.result,
                head_hit=bool(r.head_hit),
                end_hit=r.end_hit if o.is_slider else None,
                error=round(float(r.hit_error), 1) if r.head_hit and r.hit_error is not None else None,
            )
        )
        mistakes += _mistakes(pb, o, r)
    mistakes.sort(key=lambda m: (m.time, m.index))
    t = np.asarray(replay.t, dtype=float)
    first = min((n.time for n in notes), default=0.0) - pb.preempt
    last = max((n.end_time for n in notes), default=0.0)
    start = max(float(t[0]) if len(t) else first, first)
    end = min(float(t[-1]) if len(t) else last, last + 1000.0)
    return Playback(
        radius=pb.radius_raw,
        preempt=float(pb.preempt),
        fade_in=fade_in(pb.preempt, hidden),
        hidden=hidden,
        rate=float(pb.rate),
        hit300=float(pb.hit300),
        hit100=float(pb.hit100),
        hit50=float(pb.hit50),
        start=start,
        end=max(end, start),
        t=t,
        x=np.asarray(replay.x, dtype=float),
        y=np.asarray(replay.y, dtype=float),
        keys=np.asarray(replay.keys, dtype=int),
        notes=tuple(notes),
        mistakes=tuple(mistakes),
    )
