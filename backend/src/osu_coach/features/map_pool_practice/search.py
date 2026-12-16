"""Map Pool Practice's search for maps that play like the map to train (``domain/maps/pool_practice.py``): the
bundled pool's maps read from the variant table, ranked for the player by their rating engine's skill ratings."""

from __future__ import annotations

from dataclasses import replace
from typing import TYPE_CHECKING

from osu_coach.common.convert import integer, num, text
from osu_coach.common.errors import ApiError
from osu_coach.common.maps import MapRow
from osu_coach.domain.maps.pool_practice import (
    MOD_CONFIGURATIONS,
    SimilarMap,
    Target,
    Window,
    dominant_families,
    main_skill,
    similar_maps,
    similar_window,
    step1_window,
    step2_window,
)
from osu_coach.domain.maps.suggestions import SKILLS, pattern_stats
from osu_coach.domain.maps.variants import reference_curves
from osu_coach.domain.player import Profile
from osu_coach.domain.player.engines import make_engine
from osu_coach.domain.replays.models import MOD_BITS
from osu_coach.features.map_pool_practice import repository
from osu_coach.features.map_pool_practice.schemas import SimilarMaps, SimilarRequest
from osu_coach.infra.beatmaps.parser import parse_beatmap_bytes
from osu_coach.infra.variant_table import load_table

SLOWER = 15.0  # BPM slower than the map to train: Step 2's, not Step 1's

if TYPE_CHECKING:
    from osu_coach.app.workspace import Workspace


def _comfort(p: Profile | None) -> float:
    """The level the demands are measured from: the comfort level, else the replay level (as the suggestions)."""
    return (num(p.levels.comfort_stars) or num(p.levels.level_stars) or 2.5) if p else 2.5


def _abilities(p: Profile | None, theta: float) -> dict[str, float]:
    """The player's measured ratings on the 0–100 scale, from the rating engine they chose (Comfort Score or Star
    Levels): each engine maps its own ratings onto it (``map_scores``)."""
    if p is None:
        return {}
    scores = make_engine(p.engine).map_scores(p.skill_ratings, theta)
    return {k: v for k, v in scores.items() if k in SKILLS and num(v) is not None}


def patterns_with(raw: bytes, mod: str) -> dict[str, float] | None:
    """The map's pattern statistics with its slot's mod: what the variant table holds of the pool's maps in that
    configuration (``pattern_stats``, as ``infra/variant_table.map_variants`` makes them)."""
    hr, hd, rate = MOD_CONFIGURATIONS[mod]
    mods = (MOD_BITS["HR"] if hr else 0) | (MOD_BITS["HD"] if hd else 0) | (MOD_BITS["DT"] if rate != 1.0 else 0)
    try:
        stats = pattern_stats(parse_beatmap_bytes(raw), raw, mods, rate)
    except Exception:  # noqa: BLE001 - a map that can't be measured is compared by its numbers only
        return None
    if not stats:
        return None
    return {k: float(v) for k, v in stats.items() if isinstance(v, (int, float)) and not isinstance(v, bool)}


def split_steps(
    step1: list[SimilarMap], step2: list[SimilarMap], bpm: float
) -> tuple[list[SimilarMap], list[SimilarMap]]:
    """Each map in one step only. A map at DT's own speed (1.5×) in one step and at another speed in the other stays
    where it is at 1.5× (the speeds only add maps); else one that is clearly slower (``SLOWER``) trains Step 2's
    tapping, the others Step 1's reading."""
    own = {str(m.row.get("md5")): m for m in step1}
    other = {str(m.row.get("md5")): m for m in step2}

    def at_own(m: SimilarMap) -> bool:
        return abs(m.rate - 1.5) < 1e-9

    def in_step2(md5: str) -> bool:
        first, second = own[md5], other[md5]
        if at_own(first) != at_own(second):
            return at_own(second)
        return float(second.row["bpm"]) <= bpm - SLOWER

    both = own.keys() & other.keys()
    to_step2 = {md5 for md5 in both if in_step2(md5)}
    return (
        [m for m in step1 if str(m.row.get("md5")) not in to_step2],
        [m for m in step2 if str(m.row.get("md5")) not in both or str(m.row.get("md5")) in to_step2],
    )


def _row(m: SimilarMap, goal: str = "Similar Maps") -> MapRow:
    r = m.row
    md5 = str(r.get("md5"))
    return MapRow(
        md5=md5,
        beatmap_id=max(0, integer(r.get("beatmap_id")) or 0),
        beatmapset_id=max(0, integer(r.get("beatmapset_id")) or 0),
        artist=text(r.get("artist")) or "",
        title=text(r.get("title")) or "",
        version=text(r.get("version")) or "",
        creator=text(r.get("creator")),
        stars=num(r.get("stars")),
        configuration_id=f"{md5}:{m.mods}",
        mods=m.mods,
        rate=m.rate,
        bpm=num(r.get("bpm")),
        ar=num(r.get("ar")),
        od=num(r.get("od")),
        length_s=num(r.get("drain_length")),
        why=m.why,
        url=m.url,
        goal=goal,
        skill_demand=num(m.skill_demand),
        formula_score=num(m.score),
    )


def similar(ws: Workspace, req: SimilarRequest) -> SimilarMaps:
    pool = ws.pool()
    table = load_table(ws.cache_dir)
    if pool.empty or table is None:
        raise ApiError(503, "pool_missing", "The bundled map pool or its table of maps with mods is missing.")
    records = ws.memo("pool-records", lambda: pool.to_dict("records"))

    def curves():
        cols = {
            c: pool[c].to_numpy(dtype=float, na_value=float("nan"))
            for c in pool.columns
            if pool[c].dtype.kind in "fiub"
        }
        return reference_curves(cols, [s for s in SKILLS if s != "speed"])

    p = ws.profile()
    theta = _comfort(p)
    raw = repository.load_osu(ws.cache_dir, req.md5) if req.md5 else None
    patterns = patterns_with(raw, req.mod) if raw else None
    lazer = ws.preferred_client() == "lazer"
    rates = req.rates if req.mod == "DT" and lazer else None  # custom DT speeds: lazer only
    target = Target(req.mod, req.stars, req.bpm, req.ar, frozenset(req.md5s), patterns, rates)
    found_curves = ws.memo("pool-reference-curves", curves)
    abilities = _abilities(p, theta)

    adjusted: list[str] = []

    def find(name: str, window: Window) -> list[SimilarMap]:
        """The list's maps; none at the map's AR and the player plays lazer: maps of any AR with these patterns,
        played with Difficulty Adjust set to the map's AR."""
        found = similar_maps(table, records, found_curves, target, theta, abilities, window=window)
        if not found and lazer:
            found = similar_maps(
                table, records, found_curves, target, theta, abilities, window=replace(window, adjust_ar=True)
            )
            if found:
                adjusted.append(name)
        return found

    found = find("similar", similar_window(target))
    step1, step2 = split_steps(find("step1", step1_window(target)), find("step2", step2_window(target)), target.bpm)
    return SimilarMaps(
        maps=[_row(m) for m in found],
        step1=[_row(m, "Step 1") for m in step1],
        step2=[_row(m, "Step 2") for m in step2],
        comfort=theta,
        has_profile=p is not None,
        patterns=patterns is not None,
        kind=dominant_families(patterns) if patterns else [],
        skill=main_skill(patterns) if patterns else None,
        adjusted=adjusted,
    )
