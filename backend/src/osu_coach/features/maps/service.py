"""Map suggestions and skill playlists from the bundled map pool."""

from __future__ import annotations

import concurrent.futures as cf
import json
import math
import multiprocessing
import os
from collections import deque
from dataclasses import replace
from typing import TYPE_CHECKING

import numpy as np
import pandas as pd

from osu_coach.common.convert import integer, iso, num, text
from osu_coach.common.errors import ApiError, Invalid
from osu_coach.common.maps import map_rows
from osu_coach.common.texts import explain
from osu_coach.domain.maps.configuration import SearchOptions
from osu_coach.domain.maps.focus import parse_focus
from osu_coach.domain.maps.skillset import (
    NOT_ASSESSED,
    rated_skills,
    recommend,
    recommend_modified,
    star_targets,
    typical_ar,
)
from osu_coach.domain.maps.suggestions import (
    SKILLS,
    Targets,
    collection_name,
    map_url,
    skill_label,
    targets_from_profile,
)
from osu_coach.domain.maps.variants import VariantTable, recommend_from_table
from osu_coach.domain.player import Profile
from osu_coach.domain.player.engines import make_engine
from osu_coach.domain.replays.configuration import from_meta
from osu_coach.features.maps.schemas import (
    CompletedMap,
    Playlist,
    PlaylistSearchRequest,
    PlaylistSkill,
    PlaylistStage,
    Suggestions,
    SuggestionSection,
)
from osu_coach.features.maps.variant_repository import calculate_variants, verified_bytes
from osu_coach.infra.variant_table import load_table

if TYPE_CHECKING:
    from osu_coach.app.workspace import Workspace


def _scanned(ws: Workspace) -> list[dict]:
    """The player's osu!standard replays the scan found (osu! saves a replay only for a finished play), of the osu!
    version played (#189)."""
    player = ws.settings().player
    lib = ws.library
    replays = lib.of_version() if lib is not None else []
    return [
        r
        for r in replays
        if r.get("mode") == 0 and r.get("beatmap_md5") and (not player or player == "*" or r.get("player") == player)
    ]


def _played(ws: Workspace, t: Targets) -> frozenset[str]:
    """Maps the player already finished: those of the analysed replays plus those of every osu!standard replay of the
    player the scan found, so a map completed outside the analysed set (only the latest N analysed, or picked files)
    isn't suggested again (#47)."""
    return t.played | frozenset(str(r["beatmap_md5"]) for r in _scanned(ws))


def completed(ws: Workspace) -> list[CompletedMap]:
    """The pool maps the player has finished (what playlists leave out as already played), last finished first."""
    pool = _pool(ws)
    p = ws.profile()
    last: dict[str, str | None] = {}

    def seen(md5: str, when) -> None:
        at = iso(when)
        if md5 not in last or (at or "") > (last[md5] or ""):
            last[md5] = at

    for m in p.replays if p else ():
        if m.beatmap_md5:
            seen(str(m.beatmap_md5), m.date)
    for r in _scanned(ws):
        seen(str(r["beatmap_md5"]), r.get("timestamp"))
    rows = pool[pool["md5"].isin(last.keys())].to_dict("records")
    maps = [
        CompletedMap(
            md5=str(r["md5"]),
            beatmap_id=max(0, integer(r.get("beatmap_id")) or 0),
            beatmapset_id=max(0, integer(r.get("beatmapset_id")) or 0),
            artist=text(r.get("artist")) or "",
            title=text(r.get("title")) or "",
            version=text(r.get("version")) or "",
            stars=num(r.get("stars")),
            url=map_url(r),
            played_at=last[str(r["md5"])],
        )
        for r in rows
    ]
    return sorted(maps, key=lambda m: (m.played_at or "", m.md5), reverse=True)


def _pool(ws: Workspace) -> pd.DataFrame:
    pool = ws.pool()
    if pool.empty:
        raise ApiError(503, "pool_missing", "The bundled map pool is missing.")
    return pool


def _shown_pool(ws: Workspace) -> pd.DataFrame:
    """The pool without the maps the player removed from the suggestions."""
    pool = _pool(ws)
    hidden = ws.settings().hidden_maps
    return pool[~pool["md5"].isin(hidden)] if hidden else pool


def offered(p: Profile | None) -> tuple[str, ...]:
    """The skills a playlist for a skill is made for: the rating engine's (Star Levels: the skills on the star scale,
    not consistency, #166)."""
    return make_engine(p.engine).skills if p else tuple(SKILLS)


def default_skill(p: Profile | None, abilities: dict[str, float]) -> str:
    """The skill a playlist opens on: the first weakness with a rating (a skill without one has no maps to offer,
    e.g. consistency before 8 maps around the comfort level are played) that a playlist is made for, else aim."""
    return next((k for k in (p.weaknesses if p else []) if k in offered(p) and k in abilities), "aim")


def _comfort_of(p: Profile | None) -> float:
    """The level suggestions are made for: the comfort level, else the replay level."""
    return (num(p.levels.comfort_stars) or num(p.levels.level_stars) or 2.5) if p else 2.5


def measured_abilities(p: Profile | None, theta: float) -> dict[str, float]:
    """The scores suggestions work from: measurements only, on the scale the recommender reads."""
    if p is None:
        return {}
    scores = make_engine(p.engine).map_scores(p.skill_ratings, theta)
    return {k: v for k, v in scores.items() if k in SKILLS}


def skill_levels(p: Profile | None, comfort: float) -> dict[str, float]:
    """The star rating each skill's playlist is made around (Star Levels: the comfort level ``comfort`` moved toward
    the skill's own level; none under Comfort Score)."""
    if p is None:
        return {}
    engine = make_engine(p.engine)
    return {k: v for k in SKILLS if (v := engine.playlist_level(p.skill_ratings, k, comfort)) is not None}


def _manual_ratings(ratings: str | None) -> dict[str, float]:
    if not ratings:
        return {}
    try:
        manual = json.loads(ratings)
    except json.JSONDecodeError as exc:
        raise Invalid("Manual ratings must be a JSON object.", "invalid_ratings") from exc
    if not isinstance(manual, dict):
        raise Invalid("Manual ratings must be a JSON object.", "invalid_ratings")
    for key, value in manual.items():
        if (
            key not in SKILLS
            or isinstance(value, bool)
            or not isinstance(value, (int, float))
            or not math.isfinite(value)
            or not 0 <= value <= 100
        ):
            raise Invalid(f"Invalid 0–100 rating for {key}.", "invalid_ratings")
    return {key: float(value) for key, value in manual.items()}


def _options(
    p: Profile | None,
    skill: str | None,
    assessed: str | None,
    ratings: str | None,
    comfort: float | None,
    kappa: float,
    min_relevance: float,
    around_skill: bool = True,
):
    """The search's target skill, assessed skills (unless chosen: every skill with a rating), abilities, star level
    (θ), where θ came from and κ. With ``around_skill`` and no comfort given, a skill with its own star level (Star
    Levels) has its playlist made around the comfort level moved toward that level (``playlist_level``): κ, which
    moves it by the skill's score, is then 0."""
    if comfort is not None and num(comfort) is None:
        raise Invalid("Comfort stars must be a finite positive number.", "invalid_recommendation_settings")
    theta = num(comfort) if comfort is not None else None
    source = "Manual" if theta is not None else "Replay comfort"
    if theta is None and p:
        theta = num(p.levels.comfort_stars)
    if theta is None and p:
        theta = num(p.levels.level_stars)
        source = "Recent replay level fallback"
    if theta is None:
        theta = 2.5  # Visible starting assumption until the user supplies comfort stars.
        source = "Unmeasured 2.5★ starting assumption"
    manual = _manual_ratings(ratings)
    if p is not None and not make_engine(p.engine).uses_level:
        # Star Levels: a skill is a star level, not a 0-100 score against a level to try another value of; ratings
        # still sent (a selection kept from Comfort Score) are left out (#126)
        manual = {}
    abilities = {**measured_abilities(p, theta), **manual}
    target = skill or default_skill(p, abilities)
    if target not in SKILLS:
        raise Invalid(f"Unknown skill {target}.", "unknown_skill")
    if target not in offered(p):
        # a skill this engine makes no playlist for (consistency under Star Levels, a choice kept from Comfort
        # Score: the engine can be switched any time): the one a playlist opens on, its skills to assess afresh (#166)
        target, assessed = default_skill(p, abilities), None
    level = skill_levels(p, theta).get(target) if around_skill and comfort is None else None
    if level is not None:
        theta, kappa, source = level, 0.0, f"Comfort level moved toward your {skill_label(target)} level"
        abilities = {**measured_abilities(p, theta), **manual}
    checked = tuple(dict.fromkeys(assessed.split(",") if assessed is not None else rated_skills(target, abilities)))
    checked = tuple(k for k in checked if k == target or k not in NOT_ASSESSED)  # never held to them (rated_skills)
    if not checked or target not in checked or set(checked) - set(SKILLS):
        raise Invalid("Assessed skills must include the target skill.", "invalid_assessed_skills")
    if (
        theta <= 0
        or not math.isfinite(kappa)
        or kappa < 0
        or not math.isfinite(min_relevance)
        or not 0 <= min_relevance <= 1
    ):
        raise Invalid("Invalid recommendation settings.", "invalid_recommendation_settings")
    return target, checked, abilities, theta, source, kappa


SUGGESTED_MAPS = 100  # the most maps a Skill Development section lists (20 groups of five); `eligible` counts them all


def suggestions(
    ws: Workspace,
    p: Profile | None,
    kappa: float = 0.5,
    min_relevance: float = 0.3,
) -> Suggestions:
    pool = _pool(ws)
    _, _, abilities, theta, source, _ = _options(p, None, None, None, None, kappa, min_relevance, around_skill=False)
    # Use the same measured <=45 scores and three-skill limit as Overview; a map is checked on every rated skill.
    weak = sorted(
        (key for key in offered(p) if abilities.get(key, 101) <= 45),
        key=lambda key: (abilities[key], SKILLS.index(key)),
    )[:3]
    t = targets_from_profile(p) if p else Targets(comfort=theta)
    t.comfort = theta
    t.played = _played(ws, t)
    hidden = frozenset(ws.settings().hidden_maps or [])
    client = ws.preferred_client()

    def work() -> Suggestions:
        # the pool's rows, once for every skill and kept with the profile: ~50k rows take a second or two to make
        records = ws.memo("pool-records", lambda: pool.to_dict("records"))
        if hidden:
            records = [r for r in records if r["md5"] not in hidden]
        sections = []
        for target in weak:
            try:
                found = recommend(
                    records,
                    theta,
                    abilities,
                    target,
                    rated_skills(target, abilities),
                    kappa,
                    min_relevance,
                    t.played,
                    goals=("Comfort",),
                )
            except ValueError as exc:
                raise Invalid(str(exc), "invalid_recommendation_settings") from exc
            # the best of them: five at a time on the page, so thousands only cost time (to explain, send and read)
            comfort = found.goals["Comfort"]
            found = replace(found, goals={"Comfort": replace(comfort, maps=comfort.maps[:SUGGESTED_MAPS])})
            ranked = explain(found, target, t)
            data = ranked.goals["Comfort"]
            label = skill_label(target)
            sections.append(
                SuggestionSection(
                    skill=target,
                    title=label,
                    score=abilities[target],
                    skill_adjusted_stars=ranked.skill_adjusted_stars,
                    target_stars=data.target_stars,
                    target_demand=data.target_demand,
                    eligible=data.eligible,
                    excluded=data.excluded,
                    maps=map_rows(data.maps, stage=label, goal="Comfort"),
                )
            )
        return Suggestions(
            comfort=theta,
            comfort_source=source,
            pool_size=len(pool),
            hidden=len(hidden),
            sections=sections,
            collection_name=f"osu-coach: Skill Development ({theta:.1f}★)",
            preferred_client=client,
            has_profile=p is not None,
            unmeasured_skills=[skill_label(key) for key in offered(p) if key not in abilities],
        )

    # the same answer until the profile changes (the memo), or the maps played or hidden, or these choices: opening
    # Skill Development again is at once, not seconds of ranking the whole pool again
    return ws.memo(f"suggestions:{kappa}:{min_relevance}:{hash(t.played)}:{hash(hidden)}:{client}", work)


def hide(ws: Workspace, md5s: list[str]) -> int:
    hidden = set(ws.settings().hidden_maps or []) | set(md5s)
    ws.update_settings(hidden_maps=sorted(hidden))
    return len(hidden)


def playlist(
    ws: Workspace,
    skill: str | None,
    comfort: float | None,
    assessed: str | None = None,
    ratings: str | None = None,
    kappa: float = 0.5,
    min_relevance: float = 0.3,
    exclude_played: bool = True,
    focus: str | None = None,
    ar: str | None = None,
) -> Playlist:
    try:
        on = parse_focus(focus)
    except ValueError as exc:
        raise Invalid(str(exc), "invalid_focus") from exc
    chosen = _ar_choice(ar)
    pool = _shown_pool(ws)
    p = ws.profile()
    target, checked, abilities, theta, source, kappa = _options(
        p, skill, assessed, ratings, comfort, kappa, min_relevance
    )
    if on is not None and target not in abilities:
        # a weak spot to practise, of a skill without a rating yet: its maps at the player's level (50)
        abilities = {**abilities, target: 50.0}
    t = targets_from_profile(p) if p else Targets(comfort=theta)
    t.comfort = theta
    t.played = _played(ws, t)
    default = default_skill(p, abilities)
    records = pool.to_dict("records")
    level_ar = typical_ar(records, theta)
    # a weak spot of AR picks the AR itself; else the range chosen, or the one around the level
    ar_range = None if on is not None and on.kind == "ar" else (level_ar if chosen == "level" else chosen)
    try:
        ranked = recommend(
            records,
            theta,
            abilities,
            target,
            checked,
            kappa,
            min_relevance,
            t.played if exclude_played else frozenset(),
            on,
            ar_range,
        )
        ranked = explain(ranked, target, t)
    except ValueError as exc:
        raise Invalid(str(exc), "invalid_recommendation_settings") from exc
    if on is not None and on.kind == "bpm":
        ranked = _stream_speeds(ranked)
    stages = [
        PlaylistStage(
            stage=stage,
            goal=stage,
            target_stars=data.target_stars,
            target_demand=data.target_demand,
            eligible=data.eligible,
            excluded=data.excluded,
            maps=map_rows(data.maps, stage=stage, goal=stage),
        )
        for stage, data in ranked.goals.items()
    ]
    skills = [PlaylistSkill(key=k, label=skill_label(k, t), score=abilities.get(k)) for k in offered(p)]
    return Playlist(
        skill=target,
        skills=skills,
        default_skill=default,
        has_profile=p is not None,
        comfort=theta,
        comfort_source=source,
        stream_bpm=num(t.stream_bpm),
        maps=sum(stage.eligible for stage in stages),
        collection_name=collection_name(target, t) + (f" – {on.label()}" if on else ""),
        stages=stages,
        preferred_client=ws.preferred_client(),
        skill_adjusted_stars=ranked.skill_adjusted_stars,
        focus=on.label() if on else None,
        ar_range=list(ar_range) if ar_range else None,
        level_ar=list(level_ar) if level_ar else None,
        abilities=abilities,
        measured_abilities=measured_abilities(p, _comfort_of(p)),
        engine=p.engine if p else None,
        skill_levels=_levels(p),
    )


def _stream_speeds(ranked):
    """A playlist of streams at some speeds says each map's stream speed, the one it was picked by (not its top
    tapping speed, which bursts can set)."""

    def said(m):
        bpm, run = num(m.map.get("stream_bpm")), integer(m.map.get("max_run"))
        return replace(m, why=f"streams at ~{bpm:.0f} BPM (1/4), longest {run} notes") if bpm and run else m

    goals = {goal: replace(data, maps=tuple(said(m) for m in data.maps)) for goal, data in ranked.goals.items()}
    return replace(ranked, goals=goals)


def _ar_choice(text: str | None) -> tuple[float, float] | str | None:
    """The AR range asked for: "level" (none given: the typical AR around the level), None ("any") or (lo, hi)."""
    if text is None or not text.strip() or text.strip() == "level":
        return "level"
    if text.strip() == "any":
        return None
    lo, dash, hi = text.strip().partition("-")
    if not dash or not _plain_number(lo) or not _plain_number(hi) or not float(lo) <= float(hi) <= 11:
        raise Invalid(f"Invalid AR range {text!r}: give 'level', 'any' or two ARs like 9.2-9.8.", "invalid_ar_range")
    return float(lo), float(hi)


def _plain_number(text: str) -> bool:
    """Digits with at most one decimal point between them ("9", "9.25"), read without a regular expression: the text
    is the player's, and a regex over it could take long on a crafted one (CodeQL)."""
    whole, _, part = text.partition(".")
    return len(text) <= 8 and whole.isdecimal() and (part.isdecimal() or "." not in text)


def _levels(p: Profile | None) -> dict[str, float]:
    return {k: round(v, 2) for k, v in skill_levels(p, _comfort_of(p)).items()}


def validate_search(ws: Workspace, req: PlaylistSearchRequest) -> None:
    SearchOptions(req.allow_hr, req.allow_hd, req.adjustable_dt, req.min_rate, req.max_rate)
    _ar_choice(req.ar)
    _options(ws.profile(), req.skill, req.assessed, req.ratings, req.comfort, req.kappa, req.min_relevance)


def with_pool_ids(row: dict, record) -> dict:
    """A calculated variant with the pool's beatmap and set ids. Variants are calculated from the .osu file, and
    old .osu files don't name their beatmap or set (they read as 0); the pool, from the osu! website, does."""
    ids = {k: v for k in ("beatmap_id", "beatmapset_id") if (v := integer(record.get(k))) is not None and v > 0}
    return {**row, **ids} if ids else row


def _calculate_map(cache_dir, raw, options, md5, client, *screen):
    """One map's configurations, made where they are calculated: hundreds a map, slow to send to a worker."""
    return calculate_variants(cache_dir, raw, options.configurations(md5, client), *screen)


def _search_map_results(cache_dir, records, libraries, options, client, report, workers=None, targets=None):
    """Yield map results in pool order while calculating different maps in parallel.

    Retrieval stays on this thread: the download helper shares an HTTP session. At
    most one process owns a map's fixed cache temp path at a time. A cancelled job
    waits for active map calculations to finish before its exclusive gate opens.
    ``targets`` (the goals' target stars): rows only for the configurations a goal
    can rank, the rest of a map's counted (see ``variant_rows``).
    """
    total = len(records)
    screen = () if targets is None else (targets,)
    workers = workers if workers is not None else max(1, min(8, (os.cpu_count() or 2) - 1))
    n_configs = len(options.configurations("", client))  # the same for every map

    def prepare(index):
        row = records[index]
        return index, str(row["md5"]), verified_bytes(cache_dir, row, libraries)

    def calculate(item):
        index, md5, raw = item
        if raw is None:
            return index, False, [], 0, 0
        try:
            rows, unavailable = _calculate_map(cache_dir, raw, options, md5, client, *screen)
        except (OSError, ValueError):
            rows, unavailable = [], n_configs
        return index, True, rows, unavailable, n_configs

    if workers == 1:
        for index in range(total):
            report(index, total, f"Checking map {index + 1} of {total}")
            yield calculate(prepare(index))
        report(total, total, "Ranking complete")
        return

    try:
        pool = cf.ProcessPoolExecutor(max_workers=workers, mp_context=multiprocessing.get_context("spawn"))
    except (OSError, RuntimeError):
        for index in range(total):
            report(index, total, f"Checking map {index + 1} of {total}")
            yield calculate(prepare(index))
        report(total, total, "Ranking complete")
        return

    pending = deque()
    active_md5 = set()
    next_index = 0
    completed = 0
    broken = False
    try:
        while next_index < total or pending:
            report(completed, total, f"Checking map {completed + 1} of {total}")
            while next_index < total and len(pending) < 2 * workers:
                md5 = str(records[next_index]["md5"])
                if md5 in active_md5:
                    break
                report(completed, total, f"Checking map {next_index + 1} of {total}")
                item = prepare(next_index)
                future = None
                if item[2] is not None:
                    try:
                        future = pool.submit(_calculate_map, cache_dir, item[2], options, md5, client, *screen)
                    except (OSError, RuntimeError, cf.process.BrokenProcessPool):
                        broken = True
                pending.append((item, future))
                if future is not None:
                    active_md5.add(md5)
                next_index += 1
                if broken:
                    break
            if broken:
                break
            item, future = pending[0]
            if future is None:
                result = calculate(item)
            else:
                try:
                    rows, unavailable = future.result(timeout=0.25)
                except cf.TimeoutError:
                    continue
                except cf.process.BrokenProcessPool:
                    broken = True
                    break
                except (OSError, ValueError):
                    rows, unavailable = [], n_configs
                result = item[0], True, rows, unavailable, n_configs
            pending.popleft()
            active_md5.discard(item[1])
            completed += 1
            report(completed, total, f"Checking map {completed} of {total}")
            yield result
    finally:
        # In particular, do not release a cancelled job's gate while workers
        # can still write the same versioned cache files as the next search.
        pool.shutdown(wait=True, cancel_futures=True)

    if broken:
        # A worker may have finished a cache write before the pool broke. The
        # serial path reads that cache and only computes configurations missing
        # from it; no completed pool row is counted twice.
        for item, _ in pending:
            report(completed, total, f"Checking map {completed + 1} of {total}")
            yield calculate(item)
            completed += 1
        for index in range(next_index, total):
            report(completed, total, f"Checking map {completed + 1} of {total}")
            yield calculate(prepare(index))
            completed += 1
    report(total, total, "Ranking complete")


def _pool_table(pool: pd.DataFrame, cache_dir) -> VariantTable | None:
    """The variant table, when it is this pool's (it lists every pool map): a search then reads the maps'
    configurations from it, and needs no .osu file."""
    table = load_table(cache_dir)
    if table is None or not all(md5 in table.index for md5 in pool["md5"]):
        return None
    return table


def _columns(pool: pd.DataFrame) -> dict[str, np.ndarray]:
    """The pool's numbers as arrays by column (NaN: none)."""
    return {
        c: pool[c].to_numpy(dtype=float, na_value=np.nan)
        for c in pool.columns
        if pd.api.types.is_numeric_dtype(pool[c])
    }


def search(ws: Workspace, req: PlaylistSearchRequest, report) -> Playlist:
    """Exact available-map search, run only inside a cancellable background job."""
    options = SearchOptions(req.allow_hr, req.allow_hd, req.adjustable_dt, req.min_rate, req.max_rate)
    chosen = _ar_choice(req.ar)
    # the AR of a map changes with its mods and speed: no range around the level fits them all, so any AR unless chosen
    ar_range = None if chosen == "level" else chosen
    pool = _shown_pool(ws)
    p = ws.profile()
    target, checked, abilities, theta, source, kappa = _options(
        p, req.skill, req.assessed, req.ratings, req.comfort, req.kappa, req.min_relevance
    )
    t = targets_from_profile(p) if p else Targets(comfort=theta)
    t.comfort = theta
    t.played = _played(ws, t)
    client = ws.preferred_client()
    history = {}
    for analysis in ws.plays:
        meta = analysis.meta
        acc = num(meta.accuracy)
        if meta.completed and acc is not None:
            key = from_meta(meta.to_dict()).key
            history[key] = max(history.get(key, 0.0), min(1.10, max(0.0, acc / 0.95)))
    libraries = ws.libraries()
    unavailable = 0
    coverage = 0
    calculator_unavailable = 0
    unavailable_configurations = 0
    records = pool.to_dict("records")
    targets = star_targets(theta, kappa, abilities, target)

    def rows():
        nonlocal unavailable, coverage, calculator_unavailable, unavailable_configurations
        for index, found, calculated, failed_configs, _ in _search_map_results(
            ws.cache_dir, records, libraries, options, client, report, targets=targets
        ):
            if not found:
                unavailable += 1
                continue
            coverage += 1
            unavailable_configurations += failed_configs
            if not calculated:
                calculator_unavailable += 1
            yield from (with_pool_ids(row, records[index]) if isinstance(row, dict) else row for row in calculated)

    played = t.played if req.exclude_played else frozenset()
    table = _pool_table(pool, ws.cache_dir)
    if table is not None:
        report(0, len(records), "Reading the map table")
        found = recommend_from_table(
            table,
            records,
            _columns(pool),
            options,
            client,
            theta,
            abilities,
            target,
            checked,
            kappa,
            req.min_relevance,
            played,
            history,
            ar_range=ar_range,
        )
        ranked = found.recommendation
        coverage, unavailable = found.maps, found.missing_maps
        calculator_unavailable, unavailable_configurations = found.unusable_maps, found.unavailable_configurations
        report(len(records), len(records), "Ranking complete")
    else:
        ranked = recommend_modified(
            records,
            rows(),
            theta,
            abilities,
            target,
            checked,
            kappa,
            req.min_relevance,
            played,
            history,
            ar_range=ar_range,
        )
    ranked = explain(ranked, target, t)
    if ranked.candidate_count == 0 and all(key in abilities for key in checked):
        none = {"No available exact configurations": 1}
        goals = {name: replace(data, excluded={**data.excluded, **none}) for name, data in ranked.goals.items()}
        ranked = replace(ranked, goals=goals)
    stages = [
        PlaylistStage(
            stage=stage,
            goal=stage,
            target_stars=data.target_stars,
            target_demand=data.target_demand,
            eligible=data.eligible,
            excluded=data.excluded,
            maps=map_rows(data.maps, stage=stage, goal=stage),
        )
        for stage, data in ranked.goals.items()
    ]
    return Playlist(
        skill=target,
        skills=[PlaylistSkill(key=k, label=skill_label(k, t), score=abilities.get(k)) for k in offered(p)],
        default_skill=default_skill(p, abilities),
        has_profile=p is not None,
        comfort=theta,
        comfort_source=source,
        stream_bpm=num(t.stream_bpm),
        maps=sum(stage.eligible for stage in stages),
        collection_name=collection_name(target, t),
        stages=stages,
        preferred_client=client,
        skill_adjusted_stars=ranked.skill_adjusted_stars,
        abilities=abilities,
        measured_abilities=measured_abilities(p, _comfort_of(p)),
        engine=p.engine if p else None,
        skill_levels=_levels(p),
        coverage_maps=coverage,
        unavailable_maps=unavailable,
        calculator_unavailable_maps=calculator_unavailable,
        unavailable_configurations=unavailable_configurations,
        result_limit=ranked.result_limit,
        ar_range=list(ar_range) if ar_range else None,
        level_ar=list(level) if (level := typical_ar(records, theta)) else None,
    )
