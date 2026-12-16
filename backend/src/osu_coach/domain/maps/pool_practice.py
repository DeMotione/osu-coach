"""Map Pool Practice's search (map-pool-practice/SPEC.md, "What the search must find"): the bundled pool's maps that
play like a tournament map, in the same mod as its slot.

The tournament map's numbers are the ones with its slot's mod (its stars from rosu with the mod, its BPM and AR after
it), and so are its patterns: the pattern statistics the pool's maps have in the variant table (``pattern_stats``:
stream share, longest stream, stream speed, jumps, sliders, ...), measured from its own .osu in the same configuration.
Every pool map is looked at in that one configuration, read from the variant table (HR, HD and DT are pre-calculated
there; tournament slots never combine them): no pool .osu file, no calculation per pool map.

**Similar Maps** keeps the maps with the same AR (to a tenth), a BPM within :data:`BPM_SHARE` and a star rating within
:data:`STAR_WINDOW` of the tournament map's, and with the same kind of map: what the tournament map is made of (its
:data:`FAMILIES` with a share of at least :data:`DOMINANT`) must be there too, and for a stream map streams as long
(:data:`RUN_SHARE`) and as fast (:data:`STREAM_BPM_SHARE`). It ranks them by how alike their patterns are
(:func:`pattern_distance`) first, then by how close their stars and BPM are, and how well they fit the player's skills:
each skill's demand on the 0–100 rating scale (``skillset._demand``: the same numbers the Comfort suggestions show),
against the player's rating in it from their rating engine (Comfort Score or Star Levels), counts only where it is
more than :data:`MARGIN` points above it. Without the tournament map's patterns (a pool saved before they were kept)
only the numbers are compared. The easier lists (Learning Fundamentals) come later.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

import numpy as np

from osu_coach.domain.maps.skillset import _demand
from osu_coach.domain.maps.suggestions import SKILLS, map_url
from osu_coach.domain.maps.variants import (
    BY_CONFIGURATION,
    BY_GEOMETRY,
    PATTERN_COLUMNS,
    RATES,
    VariantTable,
    _approach_rate,
    _preempt,
    _reference,
    composites,
    configuration_columns,
    in_pool,
    rate_index,
)

AR_SAME = 0.05  # "the same AR": equal to a tenth
BPM_SHARE = 0.08  # a similar BPM: within 8% (at least BPM_MIN)
BPM_MIN = 6.0
STAR_WINDOW = 0.5  # a similar star rating: within half a star
STAR_SCALE = 0.25  # how much a star of difference counts against a map, against ...
MARGIN = 10.0  # skill points a map may ask beyond the player's rating before it counts against it
SIGMA = 20.0
PATTERN_WEIGHT = 3.0  # patterns count first: three times the stars and BPM together

# What a map is made of: each family's share of the notes. One the tournament map has at least DOMINANT of must be at
# least KEEP of that in a similar map: a stream map's similar maps are stream maps.
FAMILIES = {
    "streams": ("stream_share",),
    "bursts": ("burst_share",),
    "jumps": ("jump_share", "spaced_share"),
    "sliders": ("slider_share",),
}
DOMINANT = 0.25
KEEP = 0.6
RUN_SHARE = 0.6  # a stream map's similar maps have a longest stream at least this share of its own ...
RUN_ENOUGH = 40  # ... or at least this many notes (a 129-note stream's practice: any very long stream)
STREAM_BPM_SHARE = 0.08  # ... at a stream speed within this share of its own

# Pattern statistics compared, and how far apart counts as one step: shares by difference, the rest by ratio (log2).
SHARES = {
    "stream_share": 0.08,
    "burst_share": 0.08,
    "jump_share": 0.08,
    "spaced_share": 0.08,
    "spaced_stream_share": 0.08,
    "slider_share": 0.08,
    "reverse_share": 0.15,
}
RATIOS = {  # column -> (scale, the family it belongs to: compared only when the tournament map has some of it)
    "stream_bpm": (0.06, "streams"),
    "burst_bpm": (0.08, "bursts"),
    "max_run": (0.4, "streams"),
    "run_duration_p90": (0.5, "streams"),
    "long_runs": (0.6, "streams"),
    # jumps as the Aim page's weak spots measure them (focus.py): the pool's middle half of jump_dist is 2.47–2.91
    # circle widths, so a step is ~9%
    "jump_dist": (0.12, "jumps"),
    "jump_velocity": (0.2, "jumps"),
    "flow_velocity": (0.35, "streams"),
    # sliders as the slider weak spots measure them: middle halves 1.10–1.41 (length) and 6.1–8.9 (speed)
    "slider_velocity": (0.25, "sliders"),
    "slider_length_norm": (0.25, "sliders"),
    "density_median": (0.4, None),
}
FAMILY_SHARES = {  # shares compared only when the tournament map has the family: the jumps' angles (Aim page)
    "sharp_share": (0.12, "jumps"),
}
PRESENT = 0.05  # a family the tournament map has at least this share of is compared
MISSING_TERM = 4.0  # a statistic the tournament map has and the pool map lacks: two steps off
MOD_CONFIGURATIONS = {  # the slot's mod -> (HR, HD, rate) in the variant table; FM and TB play as no mod
    "NM": (False, False, 1.0),
    "FM": (False, False, 1.0),
    "TB": (False, False, 1.0),
    "HR": (True, False, 1.0),
    "HD": (False, True, 1.0),
    "DT": (False, False, 1.5),
}


@dataclass(frozen=True, slots=True)
class Target:
    """The tournament map with its slot's mod. ``patterns``: its pattern statistics in that configuration (as the
    variant table's columns; empty: not known, only the numbers are compared)."""

    mod: str
    stars: float
    bpm: float
    ar: float
    md5s: frozenset[str] = frozenset()  # its difficulties: never suggested as similar to itself
    patterns: Mapping[str, float] | None = None
    rates: tuple[float, float] | None = None  # a DT slot's speeds to look at (lazer's custom DT); none: 1.5× only


@dataclass(frozen=True, slots=True)
class SimilarMap:
    row: Mapping[str, Any]  # the pool map's row in the configuration
    mods: str
    rate: float
    url: str
    skill: str | None  # the skill the tournament map is about (else the one this map asks the most of)
    skill_demand: float | None
    pattern_distance: float | None
    score: float  # F(m): higher is closer and a better fit
    why: str


def bpm_window(bpm: float) -> float:
    return max(BPM_MIN, BPM_SHARE * bpm)


def _value(cols: Mapping[str, Any], key: str) -> float:
    v = cols.get(key)
    try:
        v = float(v)
    except (TypeError, ValueError):
        return math.nan
    return v if math.isfinite(v) else math.nan


def family_share(cols: Mapping[str, Any], family: str) -> float:
    return sum(v for k in FAMILIES[family] if math.isfinite(v := _value(cols, k)))


def dominant_families(patterns: Mapping[str, Any]) -> list[str]:
    """What the map is made of, most first: the families with at least :data:`DOMINANT` of its notes."""
    shares = {f: family_share(patterns, f) for f in FAMILIES}
    return sorted((f for f, s in shares.items() if s >= DOMINANT), key=lambda f: -shares[f])


def main_skill(patterns: Mapping[str, Any]) -> str | None:
    """The skill the map is about, from what it is made of: long streams are stamina, short ones tapping speed,
    jumps aim, sliders slider reading."""
    families = dominant_families(patterns)
    if not families:
        return None
    first = families[0]
    if first in ("streams", "bursts"):
        long = _value(patterns, "max_run") >= 16 or _value(patterns, "long_runs") >= 1
        return "stamina" if first == "streams" and long else "speed"
    return {"jumps": "aim", "sliders": "sliders"}[first]


def same_kind(
    target: Mapping[str, Any],
    cols: Mapping[str, Any],
    stream_speed: tuple[float, float] = (-STREAM_BPM_SHARE, STREAM_BPM_SHARE),
) -> bool:
    """Whether a map is the same kind as the tournament map: it has what the tournament map is made of, and for a
    stream map streams nearly as long, at a stream speed within ``stream_speed`` (shares of its own: below, above)."""
    for family in dominant_families(target):
        if family_share(cols, family) < KEEP * family_share(target, family):
            return False
    if family_share(target, "streams") >= 0.15:
        run, own = _value(cols, "max_run"), _value(target, "max_run")
        if math.isfinite(own) and not (math.isfinite(run) and run >= min(RUN_SHARE * own, RUN_ENOUGH)):
            return False
        speed, own_speed = _value(cols, "stream_bpm"), _value(target, "stream_bpm")
        low, high = stream_speed
        if math.isfinite(own_speed) and not (
            math.isfinite(speed) and own_speed * (1 + low) - 1e-9 <= speed <= own_speed * (1 + high) + 1e-9
        ):
            return False
    return True


TEMPO = frozenset({"stream_bpm", "burst_bpm", "jump_velocity", "flow_velocity", "slider_velocity"})


def pattern_distance(target: Mapping[str, Any], cols: Mapping[str, Any], tempo: bool = True) -> float:
    """How unlike the tournament map's patterns a map's are: the mean squared steps (see :data:`SHARES` and
    :data:`RATIOS`) of the statistics that matter for the tournament map, each weighted by how much of the tournament
    map its family is. 0: the same. ``tempo``: also the statistics that follow the speed (:data:`TEMPO`); without
    them a slower map with the same patterns is the same."""
    weights = {f: 0.5 + 2 * family_share(target, f) for f in FAMILIES}
    total = weight_sum = 0.0
    for key, scale in SHARES.items():
        own, other = _value(target, key), _value(cols, key)
        if not math.isfinite(own):
            continue
        family = next((f for f, keys in FAMILIES.items() if key in keys), None)
        w = weights.get(family, 0.5) if family else 0.5
        term = MISSING_TERM if not math.isfinite(other) else ((other - own) / scale) ** 2
        total += w * term
        weight_sum += w
    for key, (scale, family) in FAMILY_SHARES.items():
        own, other = _value(target, key), _value(cols, key)
        if family_share(target, family) < PRESENT or not math.isfinite(own):
            continue
        w = weights[family]
        term = MISSING_TERM if not math.isfinite(other) else ((other - own) / scale) ** 2
        total += w * term
        weight_sum += w
    for key, (scale, family) in RATIOS.items():
        own, other = _value(target, key), _value(cols, key)
        if (family is not None and family_share(target, family) < PRESENT) or (not tempo and key in TEMPO):
            continue
        if not (math.isfinite(own) and own > 0):
            continue
        w = weights.get(family, 0.5) if family else 0.5
        term = MISSING_TERM if not (math.isfinite(other) and other > 0) else (math.log2(other / own) / scale) ** 2
        total += w * term
        weight_sum += w
    return total / weight_sum if weight_sum else 0.0


def _why(target: Target, cols: Mapping[str, Any], stars: float, bpm: float, ar: float, adjusted: bool = False) -> str:
    """One short, true reason: the kind of map it is like the tournament map's, the same AR, how BPM and stars compare."""
    parts = []
    families = dominant_families(target.patterns) if target.patterns else []
    if families:
        first = families[0]
        if first in ("streams", "bursts"):
            run, speed = _value(cols, "max_run"), _value(cols, "stream_bpm" if first == "streams" else "burst_bpm")
            kind = "streams" if first == "streams" else "bursts"
            detail = f"longest {run:.0f} notes" if first == "streams" and math.isfinite(run) else ""
            if math.isfinite(speed):
                detail += f"{' at ' if detail else ''}{speed:.0f} BPM"
            parts.append(f"{kind} like it ({detail})" if detail else f"{kind} like it")
        elif first == "jumps":
            dist = _value(cols, "jump_dist")
            parts.append(f"jumps like it (~{dist:.1f} circle widths)" if math.isfinite(dist) else "jumps like it")
        else:
            parts.append(f"slider-heavy like it ({family_share(cols, 'sliders'):.0%} sliders)")
    d_ar = round(ar - target.ar, 1)
    if adjusted:
        parts.append(f"AR {target.ar:.1f} with Difficulty Adjust (its own {ar:.1f})")
    else:
        parts.append(
            f"same AR {ar:.1f}" if d_ar == 0 else f"AR {ar:.1f} ({abs(d_ar):.1f} {'lower' if d_ar < 0 else 'higher'})"
        )
    d_bpm = round(bpm - target.bpm)
    parts.append("same BPM" if d_bpm == 0 else f"{abs(d_bpm)} BPM {'faster' if d_bpm > 0 else 'slower'}")
    d_stars = stars - target.stars
    parts.append(
        "same stars" if abs(d_stars) < 0.05 else f"{abs(d_stars):.2f}★ {'harder' if d_stars > 0 else 'easier'}"
    )
    return ", ".join(parts)


@dataclass(frozen=True, slots=True)
class Window:
    """Which pool maps a list takes, around the tournament map's numbers, and how it ranks them. The ranges are
    (below, above) its own: ``ar`` and ``stars`` as differences, ``bpm`` as BPM, ``stream_speed`` as shares of its
    stream speed. A map is ranked by its pattern distance (with ``tempo``: also the statistics that follow the speed),
    then by how far its stars and BPM are from ``star_aim`` / ``bpm_aim`` (differences, in steps of ``star_step`` /
    ``bpm_step``) and its AR from the tournament map's (``ar_step``; none: not counted), and its fit to the player."""

    ar: tuple[float, float]
    bpm: tuple[float, float]
    stars: tuple[float, float]
    stream_speed: tuple[float, float]
    tempo: bool
    star_aim: float
    star_step: float
    bpm_aim: float
    bpm_step: float
    ar_step: float | None = None
    # the AR aimed at follows the BPM: the AR the tournament map has when slowed down to the map's BPM (Step 2)
    ar_follows_bpm: bool = False
    # a DT slot's speed its maps are listed at first (None: every speed competes, as for Step 2, where slower is the
    # point); the others are preferred the nearer they are to it
    rate_aim: float | None = 1.5
    # any AR: the map is played with lazer's Difficulty Adjust set to the tournament map's AR (when no map at that AR
    # has these patterns: low ARs are rare at high star ratings)
    adjust_ar: bool = False


def similar_window(target: Target) -> Window:
    """Similar Maps: the same AR, a similar BPM and star rating, the same patterns."""
    w = bpm_window(target.bpm)
    return Window(
        ar=(-AR_SAME, AR_SAME),
        bpm=(-w, w),
        stars=(-STAR_WINDOW, STAR_WINDOW),
        stream_speed=(-STREAM_BPM_SHARE, STREAM_BPM_SHARE),
        tempo=True,
        star_aim=0.0,
        star_step=STAR_SCALE,
        bpm_aim=0.0,
        bpm_step=w,
    )


# Learning Fundamentals: the same patterns, easier. A step trains other fundamentals: Step 1 reading, aim and
# precision (lower stars at the same AR and a similar BPM), Step 2 tapping, stamina and consistency (the map slowed
# down: lower BPM, and the AR it has at that speed).
STEP1_AR_DROP = 0.1  # Step 1: the same AR, a tenth lower at most
STEP2_AR_DROP = 0.6  # Step 2: the AR follows the BPM down (40 BPM slower at 270: about 0.5 lower)
STEP1_STARS = (-2.0, -0.4)  # clearly lower stars, down to two stars lower, at a similar BPM
STEP2_BPM = (-40.0, -10.0)  # clearly slower ...
STEP2_STARS = (-2.0, -0.2)  # ... and so lower stars


def step1_window(target: Target) -> Window:
    """Step 1: easier patterns, same approach rate: lower stars at the same AR (a tenth lower at most) and a similar
    BPM: the same reading at full speed, made easier."""
    w = bpm_window(target.bpm)
    return Window(
        ar=(-STEP1_AR_DROP, AR_SAME),
        bpm=(-w, w),
        stars=STEP1_STARS,
        stream_speed=(-STREAM_BPM_SHARE, STREAM_BPM_SHARE),
        tempo=False,
        star_aim=-0.8,
        star_step=0.5,
        bpm_aim=0.0,
        bpm_step=w,
        ar_step=0.1,
    )


def step2_window(target: Target) -> Window:
    """Step 2: easier patterns, lower BPM: the tournament map slowed down. The same patterns, slower, at the AR it
    has at that speed (:func:`slowed_ar`: AR 10.3 at 270 BPM is about 10.1 at 250); a DT slot's slower speeds compete
    with 1.5× (slower is the point)."""
    return Window(
        ar=(-STEP2_AR_DROP, AR_SAME),
        bpm=STEP2_BPM,
        stars=STEP2_STARS,
        stream_speed=(-0.25, -0.03),
        tempo=False,
        star_aim=-0.8,
        star_step=0.6,
        bpm_aim=-20.0,
        bpm_step=15.0,
        ar_step=0.1,
        ar_follows_bpm=True,
        rate_aim=None,
    )


def slowed_ar(ar, bpm_from, bpm_to):
    """The AR a map of AR ``ar`` at ``bpm_from`` has when played at ``bpm_to``: its approach time grows as it slows."""
    return _approach_rate(_preempt(np.asarray(ar, dtype=np.float64)) * np.asarray(bpm_from) / np.asarray(bpm_to))


def aimed_ar(win: Window, target: Target, bpm):
    """The AR a list aims at for a map at ``bpm``: the tournament map's, or (``ar_follows_bpm``) its slowed down."""
    return slowed_ar(target.ar, target.bpm, bpm) if win.ar_follows_bpm else target.ar


ADJUST = "Difficulty Adjust"  # lazer's mod: no icon, so its name in the Mods column


def adjusted_mods(mods: str) -> str:
    """The Mods column of a map played with Difficulty Adjust: "Difficulty Adjust", or "HR + Difficulty Adjust"."""
    return ADJUST if mods == "NM" else f"{mods} + {ADJUST}"


RATE_AIM = 1.5  # DT's own speed: among a map's speeds, the ones near it are preferred ...
RATE_STEP = 0.25  # ... by this much (half a step against it at 1.25× or 1.75×)
RATE_SLACK = 0.15  # AR a speed's quick estimate may miss the table's value by: the table's decides
FALLBACK_SPEEDS = 2  # a map that doesn't fit at 1.5× is read in full at its best this many other speeds


def _rates(target: Target, rate: float) -> list[float]:
    """The speeds the search looks at: the slot's own, or for a DT slot with ``target.rates`` every speed the variant
    table has in that range."""
    if target.rates is None or rate == 1.0:
        return [rate]
    low, high = target.rates
    return [r / 100 for r in RATES if r != 100 and low * 100 - 1e-6 <= r <= high * 100 + 1e-6]


def _fits(win: Window, target: Target, stars, bpm, ar, slack: float) -> np.ndarray:
    """Which configurations' stars, BPM and AR are in the window (AR with ``slack`` when it is only estimated)."""
    eps = 1e-9
    with np.errstate(invalid="ignore"):
        return (
            np.isfinite(stars)
            & (stars > 0)
            & ((ar >= target.ar + win.ar[0] - slack - eps) | win.adjust_ar)
            & ((ar <= target.ar + win.ar[1] + slack + eps) | win.adjust_ar)
            & (bpm >= target.bpm + win.bpm[0] - eps)
            & (bpm <= target.bpm + win.bpm[1] + eps)
            & (stars >= target.stars + win.stars[0] - eps)
            & (stars <= target.stars + win.stars[1] + eps)
        )


def similar_maps(
    table: VariantTable,
    records: Sequence[Mapping[str, Any]],
    curves: Mapping[str, Sequence[float | None]],
    target: Target,
    theta: float,
    abilities: Mapping[str, float],
    limit: int = 100,
    window: Window | None = None,
) -> list[SimilarMap]:
    """The pool maps most like ``target`` in ``window`` (default: Similar Maps'), best first: each map once, at its
    best speed (``target.rates``: a DT slot's speeds to look at). ``records``: the pool's rows; ``curves``: its
    reference curves (``variants.reference_curves``, NM) for the skills; ``theta``: the player's comfort level;
    ``abilities``: their measured ratings (0–100) by skill, from their rating engine (none: ranked without them)."""
    win = window or similar_window(target)
    hr, hd, own_rate = MOD_CONFIGURATIONS[target.mod]
    maps, record_of = in_pool(table, records)
    if not len(maps):
        return []
    rates = _rates(target, own_rate)
    columns = (*PATTERN_COLUMNS, *BY_CONFIGURATION, *BY_GEOMETRY)
    if len(rates) == 1:
        cols = configuration_columns(table, maps, hr, hd, rates[0], columns)
        picked = np.flatnonzero(_fits(win, target, cols["stars"], cols["bpm"], cols["ar"], 0.0))
        if not len(picked):
            return []
        sub = {k: v[picked] for k, v in cols.items()}
        found = _ranked(
            table, records, record_of, maps[picked], sub, curves, target, theta, abilities, win, hr, hd, rates[0], False
        )
        return sorted(found, key=lambda m: -m.score)[:limit]
    # DT's own speed first: a map that fits at 1.5× is listed at it (when the range has it), and only the others are
    # looked for at other speeds. Every speed of every map is looked at quickly (stars from the table, BPM and AR from
    # the map's own); a map is read in full at its best few (FALLBACK_SPEEDS), in case the best fails the patterns or
    # the table's exact AR, and keeps its best (as a playlist keeps a map's best configuration).
    best: dict[str, SimilarMap] = {}

    def rank(picked: np.ndarray, rate: float) -> None:
        sub = configuration_columns(table, maps[picked], hr, hd, rate, columns)
        for m in _ranked(
            table, records, record_of, maps[picked], sub, curves, target, theta, abilities, win, hr, hd, rate, True
        ):
            md5 = str(m.row.get("md5"))
            if md5 not in best or m.score > best[md5].score:
                best[md5] = m

    own = None if win.rate_aim is None else next((r for r in rates if abs(r - win.rate_aim) < 1e-9), None)
    if own is not None:
        cols = configuration_columns(table, maps, hr, hd, own, ("stars", "bpm", "ar"))
        picked = np.flatnonzero(_fits(win, target, cols["stars"], cols["bpm"], cols["ar"], 0.0))
        if len(picked):
            rank(picked, own)
    done = np.zeros(len(maps), dtype=bool)
    if best:
        index = {md5: i for i, md5 in enumerate(str(records[int(record_of[t])].get("md5")) for t in maps)}
        done[[index[md5] for md5 in best if md5 in index]] = True
    others = [r for r in rates if own is None or abs(r - own) >= 1e-9]
    if not others:
        return sorted(best.values(), key=lambda m: -m.score)[:limit]
    base = configuration_columns(table, maps, hr, hd, 1.0, ("bpm", "ar"))
    costs = np.full((len(maps), len(others)), np.inf, dtype=np.float32)
    for k, rate in enumerate(others):
        stars = table.value("stars", maps, int(hr), int(hd), rate_index(rate))
        bpm = base["bpm"] * rate
        ar = _approach_rate(_preempt(base["ar"]) / rate)
        fits = _fits(win, target, stars, bpm, ar, RATE_SLACK) & ~done
        with np.errstate(invalid="ignore"):
            cost = (((stars - target.stars) - win.star_aim) / win.star_step) ** 2
            cost += (((bpm - target.bpm) - win.bpm_aim) / win.bpm_step) ** 2
            if win.ar_step and not win.adjust_ar:
                cost += ((ar - aimed_ar(win, target, bpm)) / win.ar_step) ** 2
            if win.rate_aim is not None:
                cost += 0.5 * ((rate - win.rate_aim) / RATE_STEP) ** 2
        costs[fits, k] = cost[fits]
    order = np.argsort(costs, axis=1)[:, :FALLBACK_SPEEDS]
    for column in range(order.shape[1]):
        k_of = order[:, column]
        usable = np.isfinite(costs[np.arange(len(maps)), k_of])
        for k in np.unique(k_of[usable]):
            rank(np.flatnonzero(usable & (k_of == k)), others[k])
    # the maps at DT's own speed first, as without the range; the other speeds add to them
    out = sorted(
        best.values(),
        key=lambda m: (win.rate_aim is not None and abs(m.rate - win.rate_aim) >= 1e-9, -m.score),
    )
    return out[:limit]


def _ranked(table, records, record_of, maps, sub, curves, target, theta, abilities, win, hr, hd, rate, any_rate):
    """The maps ``maps`` (table indices) at one speed that fit the window, scored. ``sub``: their columns there."""
    eps = 1e-9
    n = len(maps)
    skills = [s for s in SKILLS if s == "speed" or s in curves]
    features = composites(sub, hd, skills, n)
    refs = {s: _reference(curves[s], sub["stars"]) for s in skills if s != "speed"}
    mods = ("HR" if hr else "") + ("HD" if hd else "") + ("DT" if rate != 1.0 else "") or "NM"
    patterns = target.patterns or None
    about = main_skill(patterns) if patterns else None
    out = []
    for i in range(n):
        record = records[int(record_of[maps[i]])]
        if str(record.get("md5")) in target.md5s:
            continue
        values = {k: float(v[i]) for k, v in sub.items() if np.isfinite(v[i])}
        s, b, a = _value(values, "stars"), _value(values, "bpm"), _value(values, "ar")
        if not (math.isfinite(s) and s > 0 and math.isfinite(b) and math.isfinite(a)):
            continue
        if not win.adjust_ar and not (target.ar + win.ar[0] - eps <= a <= target.ar + win.ar[1] + eps):
            continue  # the table's AR at this speed decides (the quick look only estimated it)
        if patterns and not same_kind(patterns, values, win.stream_speed):
            continue
        demands: dict[str, float] = {}
        for skill in skills:
            value = float(features[skill][i])
            ref = None if skill == "speed" else float(refs[skill][i])
            usable = skill == "speed" or (ref is not None and math.isfinite(ref) and ref > 0)
            if math.isfinite(value) and value > 0 and usable:
                demands[skill] = _demand(skill, value, s, theta, ref)
        over = {k: d - abilities[k] for k, d in demands.items() if k in abilities}
        risk = sum((max(0.0, o - MARGIN) / SIGMA) ** 2 for o in over.values())
        closeness = (((s - target.stars) - win.star_aim) / win.star_step) ** 2
        closeness += (((b - target.bpm) - win.bpm_aim) / win.bpm_step) ** 2
        if win.ar_step and not win.adjust_ar:
            closeness += ((a - float(aimed_ar(win, target, b))) / win.ar_step) ** 2
        if any_rate and win.rate_aim is not None:
            closeness += 0.5 * ((rate - win.rate_aim) / RATE_STEP) ** 2
        distance = pattern_distance(patterns, values, win.tempo) if patterns else None
        main = about if about in demands else None
        if main is None:
            main = max(over, key=over.get) if over else (max(demands, key=demands.get) if demands else None)
        row = {**record, **values, "stars": s, "bpm": b, "ar": target.ar if win.adjust_ar else a}
        out.append(
            SimilarMap(
                row=row,
                mods=adjusted_mods(mods) if win.adjust_ar else mods,
                rate=rate,
                url=map_url(record),
                skill=main,
                skill_demand=demands.get(main) if main else None,
                pattern_distance=distance,
                score=-(PATTERN_WEIGHT * (distance or 0.0) + closeness + risk),
                why=_why(target, values, s, b, a, adjusted=win.adjust_ar),
            )
        )
    return out
