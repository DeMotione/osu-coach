"""Map Pool Practice's search for maps that play like the map to train (``domain/maps/pool_practice.py``): the
bundled pool's maps read from the variant table, ranked for the player by their rating engine's skill ratings."""

from __future__ import annotations

from typing import TYPE_CHECKING

from osu_coach.common.convert import integer, num, text
from osu_coach.common.errors import ApiError
from osu_coach.common.maps import MapRow
from osu_coach.domain.maps.pool_practice import (
    MOD_CONFIGURATIONS,
    SimilarMap,
    Target,
    dominant_families,
    main_skill,
    similar_maps,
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


def _row(m: SimilarMap) -> MapRow:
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
        goal="Similar Maps",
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
    target = Target(req.mod, req.stars, req.bpm, req.ar, frozenset(req.md5s), patterns)
    found = similar_maps(table, records, ws.memo("pool-reference-curves", curves), target, theta, _abilities(p, theta))
    return SimilarMaps(
        maps=[_row(m) for m in found],
        comfort=theta,
        has_profile=p is not None,
        patterns=patterns is not None,
        kind=dominant_families(patterns) if patterns else [],
        skill=main_skill(patterns) if patterns else None,
    )
