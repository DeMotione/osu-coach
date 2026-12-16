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
    VariantTable,
    _reference,
    composites,
    configuration_columns,
    in_pool,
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


def same_kind(target: Mapping[str, Any], cols: Mapping[str, Any]) -> bool:
    """Whether a map is the same kind as the tournament map: it has what the tournament map is made of, and for a
    stream map streams nearly as long and as fast."""
    for family in dominant_families(target):
        if family_share(cols, family) < KEEP * family_share(target, family):
            return False
    if family_share(target, "streams") >= 0.15:
        run, own = _value(cols, "max_run"), _value(target, "max_run")
        if math.isfinite(own) and not (math.isfinite(run) and run >= min(RUN_SHARE * own, RUN_ENOUGH)):
            return False
        speed, own_speed = _value(cols, "stream_bpm"), _value(target, "stream_bpm")
        if math.isfinite(own_speed) and not (
            math.isfinite(speed) and abs(speed - own_speed) <= STREAM_BPM_SHARE * own_speed
        ):
            return False
    return True


def pattern_distance(target: Mapping[str, Any], cols: Mapping[str, Any]) -> float:
    """How unlike the tournament map's patterns a map's are: the mean squared steps (see :data:`SHARES` and
    :data:`RATIOS`) of the statistics that matter for the tournament map, each weighted by how much of the tournament
    map its family is. 0: the same."""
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
        if family is not None and family_share(target, family) < PRESENT:
            continue
        if not (math.isfinite(own) and own > 0):
            continue
        w = weights.get(family, 0.5) if family else 0.5
        term = MISSING_TERM if not (math.isfinite(other) and other > 0) else (math.log2(other / own) / scale) ** 2
        total += w * term
        weight_sum += w
    return total / weight_sum if weight_sum else 0.0


def _why(target: Target, cols: Mapping[str, Any], stars: float, bpm: float, ar: float) -> str:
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
    parts.append(f"same AR {ar:.1f}")
    d_bpm = round(bpm - target.bpm)
    parts.append("same BPM" if d_bpm == 0 else f"{abs(d_bpm)} BPM {'faster' if d_bpm > 0 else 'slower'}")
    d_stars = stars - target.stars
    parts.append(
        "same stars" if abs(d_stars) < 0.05 else f"{abs(d_stars):.2f}★ {'harder' if d_stars > 0 else 'easier'}"
    )
    return ", ".join(parts)


def similar_maps(
    table: VariantTable,
    records: Sequence[Mapping[str, Any]],
    curves: Mapping[str, Sequence[float | None]],
    target: Target,
    theta: float,
    abilities: Mapping[str, float],
    limit: int = 100,
) -> list[SimilarMap]:
    """The pool maps most like ``target``, best first. ``records``: the pool's rows; ``curves``: its reference curves
    (``variants.reference_curves``, NM) for the skills; ``theta``: the player's comfort level; ``abilities``: their
    measured ratings (0–100) by skill, from their rating engine (none: ranked without them)."""
    hr, hd, rate = MOD_CONFIGURATIONS[target.mod]
    maps, record_of = in_pool(table, records)
    if not len(maps):
        return []
    columns = (*PATTERN_COLUMNS, *BY_CONFIGURATION, *BY_GEOMETRY)
    cols = configuration_columns(table, maps, hr, hd, rate, columns)
    stars, bpm, ar = cols["stars"], cols["bpm"], cols["ar"]
    with np.errstate(invalid="ignore"):
        keep = (
            np.isfinite(stars)
            & (stars > 0)
            & (np.abs(ar - target.ar) <= AR_SAME + 1e-9)
            & (np.abs(bpm - target.bpm) <= bpm_window(target.bpm))
            & (np.abs(stars - target.stars) <= STAR_WINDOW)
        )
    picked = np.flatnonzero(keep)
    if not len(picked):
        return []
    sub = {k: v[picked] for k, v in cols.items()}
    n = len(picked)
    skills = [s for s in SKILLS if s == "speed" or s in curves]
    features = composites(sub, hd, skills, n)
    refs = {s: _reference(curves[s], sub["stars"]) for s in skills if s != "speed"}
    mods = ("HR" if hr else "") + ("HD" if hd else "") + ("DT" if rate != 1.0 else "") or "NM"
    patterns = target.patterns or None
    about = main_skill(patterns) if patterns else None
    out = []
    for i in range(n):
        record = records[int(record_of[maps[picked[i]]])]
        if str(record.get("md5")) in target.md5s:
            continue
        values = {k: float(v[i]) for k, v in sub.items() if np.isfinite(v[i])}
        if patterns and not same_kind(patterns, values):
            continue
        s, b, a = float(sub["stars"][i]), float(sub["bpm"][i]), float(sub["ar"][i])
        demands: dict[str, float] = {}
        for skill in skills:
            value = float(features[skill][i])
            ref = None if skill == "speed" else float(refs[skill][i])
            usable = skill == "speed" or (ref is not None and math.isfinite(ref) and ref > 0)
            if math.isfinite(value) and value > 0 and usable:
                demands[skill] = _demand(skill, value, s, theta, ref)
        over = {k: d - abilities[k] for k, d in demands.items() if k in abilities}
        risk = sum((max(0.0, o - MARGIN) / SIGMA) ** 2 for o in over.values())
        closeness = ((s - target.stars) / STAR_SCALE) ** 2 + ((b - target.bpm) / bpm_window(target.bpm)) ** 2
        distance = pattern_distance(patterns, values) if patterns else None
        main = about if about in demands else None
        if main is None:
            main = max(over, key=over.get) if over else (max(demands, key=demands.get) if demands else None)
        row = {**record, **values, "stars": s, "bpm": b, "ar": a}
        out.append(
            SimilarMap(
                row=row,
                mods=mods,
                rate=rate,
                url=map_url(record),
                skill=main,
                skill_demand=demands.get(main) if main else None,
                pattern_distance=distance,
                score=-(PATTERN_WEIGHT * (distance or 0.0) + closeness + risk),
                why=_why(target, values, s, b, a),
            )
        )
    out.sort(key=lambda m: -m.score)
    return out[:limit]
