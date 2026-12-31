"""The analysis pages (Overview, Aim, Tapping, Sliders & Reading) built from the profile."""

from __future__ import annotations

import dataclasses
import datetime as dt
from typing import TYPE_CHECKING

from osu_coach.common import clicks as shared_clicks
from osu_coach.common import frames
from osu_coach.common.clicks import Clicks
from osu_coach.common.convert import integer, iso, num
from osu_coach.common.maps import map_rows
from osu_coach.common.texts import SKILL_LABELS, message
from osu_coach.domain.maps.skillset import rated_skills, recommend
from osu_coach.domain.maps.suggestions import targets_from_profile
from osu_coach.domain.player import Profile, weight_table
from osu_coach.domain.player.engines import ENGINE_LABELS, Rated, compare, make_engine
from osu_coach.domain.player.engines.consistency import star_consistency
from osu_coach.domain.player.engines.readiness import MAX_GAP, default_target, targets
from osu_coach.domain.player.records import UNRATED, SkillRating
from osu_coach.features.dashboard import charts
from osu_coach.features.dashboard import schemas as S

if TYPE_CHECKING:
    from osu_coach.app.workspace import Workspace


DIR_ANGLE = {
    "right": 0,
    "up-right": 45,
    "up": 90,
    "up-left": 135,
    "left": 180,
    "down-left": 225,
    "down": 270,
    "down-right": 315,
}


# ------------------------------------------------------------------ summary and replays
def summary(ws: Workspace, p: Profile) -> S.ProfileSummary:
    return S.ProfileSummary(
        player_label=ws.player_label,
        replay_set=ws.replay_set(),
        replays=int(p.overview.replays),
        notes=int(p.overview.objects),
        level_stars=num(p.levels.level_stars),
    )


def analysed_replays(p: Profile) -> list[S.AnalysedReplay]:
    rows = []
    for m, w in zip(p.replays, p.weights, strict=True):
        weight = num(w)
        rows.append(
            S.AnalysedReplay(
                key=str(m.key),
                played_at=iso(m.date),
                map=m.map_name or "",
                mods=m.mod_string or "NM",
                stars=num(m.stars),
                weight=1.0 if weight is None else weight,
                accuracy=num(m.accuracy),
                misses=integer(m.nmiss),
                combo=integer(m.max_combo),
                ur=num(m.ur),
                sim_agreement=num(m.sim_agreement),
                path=m.source_path or "",
                beatmap_md5=m.beatmap_md5,
            )
        )
    rows.sort(key=lambda r: r.played_at or "", reverse=True)
    return rows


# ------------------------------------------------------------------ skill facts (Overview hover)
# what a Comfort-Based 50 is: an assumption about the comfort level's maps, not measured on other players
COMFORT_50 = "50 = what maps at your comfort level ask for (assumed)"


def natural_text(row: SkillRating) -> str | None:
    """An IRT ability in units players know (BPM, AR, OD); None for the other skills."""
    natural = num(row.natural)
    if natural is None or row.state not in ("measured", "provisional"):
        return None
    unit = row.natural_unit
    if unit == "BPM":
        return f"≈ {natural:.0f} BPM"
    if unit == "OD":
        return f"≈ 90% 300s at OD {natural:.1f}"
    if unit == "AR":
        return f"≈ AR {natural:.1f}"
    return None


def irt_stars(row: SkillRating) -> tuple[float | None, float | None, float | None]:
    """An IRT rating's map star rating with its range, as shown. A lower bound (``untested``) is never put above the
    hardest maps the player played of the skill: nothing harder was seen, so "holds up on 9★ maps" can't be said."""
    stars, low, high = num(row.stars), num(row.stars_low), num(row.stars_high)
    played = num((row.reason.values or {}).get("maps")) if row.state == "untested" and row.reason else None
    if stars is not None and played is not None and stars > played:
        stars = low = played
    return stars, low, high


def irt_level_text(row: SkillRating) -> str | None:
    """An IRT rating as the map star rating the skill holds up on (up to there the player fails about 2 in 100 of
    its notes, accuracy: hits 90% of single notes as 300s, on maps made like theirs), with its likely range and
    units players know; None without a measured or lower-bound rating."""
    stars, low, high = irt_stars(row)
    if stars is None:
        return None
    if row.state == "untested":
        return f"{stars:.1f}★+ · limit not found yet · {message(row.reason)}"
    if row.state not in ("measured", "provisional"):
        return None
    text = f"holds up on {stars:.1f}★ maps"
    if low is not None and high is not None and round(high, 1) > round(low, 1):
        text += f" (likely {low:.1f}–{high:.1f}★)"
    shown = natural_text(row)
    return f"{text} · {shown}" if shown else text


def irt_facts(row: SkillRating) -> list[str]:
    """The numbers behind an IRT rating: the 0–100 score other pages read (against maps of the player's level, not
    against other players) and what it is fitted on."""
    facts = []
    level = num(row.expected)
    if row.score is not None and level is not None:
        bound = "at least " if row.state == "untested" else ""
        facts.append(f"{bound}{row.score:.0f} of 100 against maps of your level ({level:.1f}★), for charts and goals")
    facts.append(f"worked out from every note of {row.maps} plays")
    if row.reason and row.state not in ("measured", "untested"):  # untested: its reason is the score text already
        facts.append(message(row.reason))
    return facts


def skill_facts(skill: str, row: SkillRating) -> list[str]:
    """The player's own numbers behind a skill rating."""
    if skill == "consistency":
        low, high = num(row.low), num(row.high)
        where = f" of {low:.1f}–{high:.1f}★" if low is not None and high is not None else ""
        facts = [f"{row.maps} different maps{where}, {row.min_maps or 0} needed ({row.plays or 0} plays)"]
        usual, swing = num(row.map_score), num(row.swing)
        if usual is not None and swing is not None:
            facts.append(
                f"on average you keep {num(row.mean_combo) or 0:.0%} of a map's combo (full combo on "
                f"{num(row.full_combo_share) or 0:.0%} of the maps) at {num(row.mean_accuracy) or 0:.1%}"
            )
            facts.append(
                f"usual map score {100 * usual:.0f}, swinging ±{100 * swing:.0f} between maps"
                + (f"; {row.weak_maps} maps under 20% of the combo" if row.weak_maps else "")
            )
        return facts
    if row.state is not None:
        return irt_facts(row)
    facts = [f"{row.maps} relevant map/mod configurations"]
    measured, expected = num(row.measured), num(row.expected)
    if measured is not None and expected is not None:
        if skill == "accuracy":
            if row.hit_single_notes is not None:
                facts.append(f"{row.hit_single_notes:,} hit single notes")
            facts.append(f"{100 * (1 - measured):.3g}% hit as 300s")
            facts.append(
                f"non-300 rate on hit single notes (lower is better): "
                f"{100 * measured:.3g}% vs assumed {100 * expected:.3g}%"
            )
        else:
            facts.append(f"measured {measured:.3g} vs assumed reference {expected:.3g}")
    if row.parts:
        facts.append("measured durations: " + ", ".join(f"{p.duration} s" for p in row.parts))
    if row.reason:
        facts.append(message(row.reason))
    return facts


# ------------------------------------------------------------------ overview
def overview(p: Profile) -> S.Overview:
    ov, lv = p.overview, p.levels
    level = num(lv.level_stars)
    weights = (
        [S.LevelWeight(stars_off=float(d), weight=float(w)) for d, w in weight_table(level)[1:]]
        if level is not None
        else []
    )
    level_info = S.LevelInfo(
        stars=level,
        detected=num(lv.level_detected),
        override=bool(lv.level_override),
        recent_n=int(lv.level_recent_n or 0),
        band=float(lv.level_band or 0.5),
        sigma=float(lv.level_sigma or 0.5),
        weights=weights,
        replays=len(p.replays),
        weighted_replays=float(ov.weighted_replays),
    )
    kpis = S.OverviewKpis(
        play_minutes=num(ov.play_minutes),
        comfort_stars=num(lv.comfort_stars),
        misses_per_100=num(ov.misses_per_100),
        accuracy=num(ov.accuracy),
    )
    comfort_level = num(lv.comfort_stars) or level
    relative_scores = {key: row.score for key, row in p.skill_ratings.items()} if comfort_level else {}

    def skill_row(k: str) -> S.SkillScore:
        row = p.skill_ratings.get(k, UNRATED)
        score = num(relative_scores.get(k))
        at_least = num(row.at_least) if (score is None or row.state == "untested") and comfort_level else None
        level_text = irt_level_text(row) if row.state is not None else None
        shown_stars = irt_stars(row)
        if level_text is not None:  # Star-Scale IRT: the map star rating the skill holds up on
            text = level_text
        elif score is not None:
            what = "combo and accuracy held from map to map around your level" if k == "consistency" else None
            text = f"{score:.0f} of 100 · {what or COMFORT_50}"
        elif row.state is not None:  # Star-Scale IRT: why there's no score, in words
            text = message(row.reason) or "not enough data"
        elif at_least is not None:
            text = f"at least {at_least:.0f} · your maps haven't tested it to its limit yet"
        else:
            text = message(row.reason) or "not enough data"
        return S.SkillScore(
            key=k,
            label=SKILL_LABELS[k],
            score=score,
            score_text=text,
            low_data=score is not None and row.maps < 10,
            too_few_misses=False,
            n=int(row.hit_single_notes or row.maps or 0),
            facts=skill_facts(k, row),
            needs=message(row.needs) if score is None or (row.state == "untested" and score < 100) else None,
            at_least=at_least,
            stars=shown_stars[0],
            stars_low=shown_stars[1],
            stars_high=shown_stars[2],
            state=row.state,
            natural=num(row.natural),
            natural_unit=row.natural_unit,
        )

    # the skills the engine rates (Star Levels: not consistency, #166)
    skills = [skill_row(k) for k in make_engine(p.engine).skills]
    few = [SKILL_LABELS.get(k, k) for k, v in p.skill_ratings.items() if v.score is None]
    stam = p.skill_ratings.get("stamina", UNRATED)
    stamina = []
    if stam.score is not None:
        # the durations behind the stamina rating: measured on enough map/mod setups and tested at the level
        stamina = [
            S.StaminaPoint(seconds=float(part.duration), bpm=float(part.measured), typical=num(part.expected))
            for part in stam.parts or ()
            if part.counts
        ]
    mb = p.miss_breakdown or {}
    total = sum(mb.values()) or 1.0
    raw = p.miss_breakdown_raw or {}
    causes = [
        S.MissCause(cause=k, share=float(v) / total, misses=int(raw.get(k, 0)))
        for k, v in sorted(mb.items(), key=lambda kv: -kv[1])
    ]
    split = p.aim.split
    aim_split = None
    if split and split.aim.ratio is not None and split.speed_aim.ratio is not None:
        aim_split = S.AimSplit(fast_ratio=split.speed_aim.ratio, normal_ratio=split.aim.ratio)
    return S.Overview(
        level=level_info,
        kpis=kpis,
        skills=skills,
        few_data=few,
        compare=star_compare(p),
        stamina=stamina,
        sliders_scored=relative_scores.get("sliders") is not None,
        strengths=[SKILL_LABELS[k] for k in p.strengths],
        weaknesses=[SKILL_LABELS[k] for k in p.weaknesses],
        miss_causes=causes,
        aim_split=aim_split,
        sim_exact_share=num(ov.sim_exact_share),
        sim_agreement=num(ov.sim_agreement),
        engine=p.engine,
        engine_label=ENGINE_LABELS.get(p.engine, p.engine),
    )


# ------------------------------------------------------------------ comparing with other star ratings
def consistency_at(p: Profile, comfort: float, stars: float, at_comfort: bool) -> S.CompareSkill:
    """Consistency isn't moved from the comfort level like the other skills: it is measured on the player's own maps
    of that star rating (7★ and 7.5★: maps of 7.00–7.99★)."""
    row = star_consistency(p.replays, comfort if at_comfort else stars, comfort=at_comfort)
    base = num(p.skill_ratings.get("consistency", UNRATED).score)
    score = num(row.score)
    return S.CompareSkill(
        key="consistency",
        score=score,
        change=round(score - base, 1) if score is not None and base is not None else None,
        demand=None,
        maps=row.maps,
        needs=message(row.needs),
    )


def star_compare(p: Profile) -> S.StarCompare:
    """The comfort-level scores moved to each star rating offered, with the chance to pass its maps cleanly."""
    comfort = num(p.levels.comfort_stars)
    if comfort is None:
        return S.StarCompare(comfort=None, max_gap=MAX_GAP, targets=[], default_target=None)
    rated = p.rated or Rated(engine=p.engine, skills=p.skill_ratings)
    out = []
    for stars, locked in targets(comfort):
        if locked:
            out.append(
                S.CompareTarget(stars=stars, comfort=False, locked=True, skills=[], weakest=None, pass_chance=None)
            )
            continue
        at_comfort = stars == round(comfort, 1)  # exactly the comfort level, so it shows its own scores
        c = compare(rated, comfort, comfort if at_comfort else stars)
        skills = [
            S.CompareSkill(
                key=k,
                score=num(v.score),
                change=num(v.change),
                demand=num(v.demand),
                maps=None,
                needs=None,
                at_least=num(v.at_least),
            )
            if v
            else S.CompareSkill(key=k, score=None, change=None, demand=None, maps=None, needs=None)
            for k, v in c.skills.items()
        ]
        if "consistency" in make_engine(p.engine).skills:  # not rated under Star Levels (#166)
            skills.append(consistency_at(p, comfort, stars, at_comfort))
        weakest = min((s for s in skills if s.score is not None), key=lambda s: s.score, default=None)
        out.append(
            S.CompareTarget(
                stars=stars,
                comfort=at_comfort,
                locked=False,
                skills=skills,
                weakest=weakest.key if weakest else None,
                pass_chance=num(c.pass_chance),
            )
        )
    return S.StarCompare(comfort=comfort, max_gap=MAX_GAP, targets=out, default_target=default_target(comfort))


# ------------------------------------------------------------------ aim
def aim(ws: Workspace, p: Profile) -> S.AimPage:
    a, wq = p.aim, p.worst_quadrant
    kpis = S.AimKpis(
        jump_miss_rate=num(a.jump_miss_rate),
        near_miss_share=num(a.near_miss_share),
        jump_along_pct=num(a.jump_along_pct),
    )
    worst = None
    if wq:
        worst = S.WorstQuadrant(
            quadrant=wq.quadrant,
            miss_rate=float(wq.miss_rate),
            rest_miss_rate=float(wq.rest_miss_rate),
            relative_risk=num(wq.relative_risk),
            significant=bool(wq.significant),
        )
    q = frames.quadrants(p)
    quadrants = [
        S.QuadrantCell(
            quadrant=k,
            miss_rate=num(q.loc[k, "miss_rate"]),
            misses=float(q.loc[k, "misses"]),
            objects=float(q.loc[k, "objects"]),
        )
        for k in ("top-left", "top-right", "bottom-left", "bottom-right")
    ]
    d = frames.directions(p)
    directions = [
        S.DirectionRow(
            direction=k, angle=DIR_ANGLE[k], miss_rate=num(d.loc[k, "miss_rate"]), objects=float(d.loc[k, "objects"])
        )
        for k in DIR_ANGLE
    ]
    dist = frames.distances(p).reset_index()
    distances = [
        S.DistanceRow(
            bin=str(r["dbin"]), miss_rate=num(r["miss_rate"]), objects=float(r["objects"]), along=num(r["along"])
        )
        for r in dist.to_dict("records")
    ]
    ang = frames.angles(p).reset_index()
    angles = [
        S.AngleRow(bin=str(r["abin"]), objects=float(r["objects"]), miss_rate=num(r["miss_rate"]))
        for r in ang.to_dict("records")
    ]
    return S.AimPage(
        kpis=kpis,
        worst_quadrant=worst,
        quadrants=quadrants,
        directions=directions,
        distances=distances,
        angles=angles,
    )


# ------------------------------------------------------------------ tapping
def _stream_along(part: dict) -> S.StreamAlong:
    lines = []
    for key, B in part["lines"].items():
        pts = [
            S.StreamPoint(x=float(r["x"]), miss_rate=num(r["miss_rate"]), ur=num(r["ur"]), n=int(r["n"]))
            for r in B.to_dict("records")
        ]
        lines.append(S.StreamLine(key=key, points=pts))
    return S.StreamAlong(step=float(part["step"]), lines=lines)


def _stream_speed(p: Profile) -> S.StreamSpeed | None:
    t = p.tapping
    if not p.stream_profile:
        return None
    rows = [
        S.StreamSpeedRow(
            bpm=int(r.bpm_bin),
            objects=float(r.objects),
            tap_miss_rate=num(r.tap_miss_rate),
            speed_aim_rate=num(r.speed_aim_rate),
            ur=num(r.ur),
            ur_best=num(r.ur_best),
            ur_plays=integer(r.ur_plays) or 0,
            ur_trend=num(r.ur_trend),
            weak=bool(r.weak),
        )
        for r in p.stream_profile
    ]
    return S.StreamSpeed(rows=rows, comfort_bpm=num(t.comfort_bpm), limit_bpm=num(t.limit_bpm))


def _fall_behind(ws: Workspace, p: Profile) -> S.FallBehind:
    f = p.fall_behind
    fb = frames.fall_behind(p)  # its curves as data frames
    curves = fb["curves"]
    available = curves is not None and len(curves) >= 3 and "abs_err" in curves
    pts = []
    if available:
        pts = [
            S.FallBehindPoint(
                group=str(r["group"]),
                pos=int(r["pos"]),
                abs_err=num(r["abs_err"]),
                err=num(r["err"]),
                miss_rate=num(r["miss_rate"]),
                n=integer(r["n"]) or 0,
            )
            for r in curves.to_dict("records")
        ]
    cb = fb["curves_bpm"]
    by_speed = []
    if cb is not None and len(cb) >= 3:
        by_speed = [
            S.FallBehindSpeedPoint(
                group=str(r["group"]),
                pos=int(r["pos"]),
                rel_err=num(r["rel_err"]),
                abs_err=num(r["abs_err"]),
                miss_rate=num(r["miss_rate"]),
                n=integer(r["n"]) or 0,
            )
            for r in cb.to_dict("records")
        ]
    speed = charts.fall_behind_by_speed(cb)
    curve = fb["curve"]
    lo, hi = (f.practice_notes if f else None) or (None, None)
    comfort = integer(f.comfort_notes) if f else None
    comfortable_maps = practice_maps = None
    if available and comfort and lo:
        pool = ws.pool()
        if not pool.empty:
            t = targets_from_profile(p)
            easy_lo = max(9, int(comfort * 0.6))
            # every skill with a rating is checked, as on the playlists: no map asks one for much more than the rating
            abilities = make_engine(p.engine).map_scores(p.skill_ratings, t.comfort)
            # stamina without a rating yet (too few long streams for the Comfort engine): its maps at the player's
            # level, as a playlist for a weak spot does (#191)
            abilities.setdefault("stamina", 50.0)
            for low, high, goal in ((easy_lo, comfort, "Comfort"), (int(lo), int(hi), "Push")):
                subset = pool[(pool["max_run"] >= low) & (pool["max_run"] <= high)]
                data = recommend(
                    subset.to_dict("records"),
                    t.comfort,
                    abilities,
                    "stamina",
                    rated_skills("stamina", abilities),
                    min_relevance=0.0,
                    played=t.played,
                )
                picked = data.goals[goal]
                maps = []
                for m in picked.maps:
                    bpm = num(m.map.get("stream_bpm")) or num(m.map.get("burst_bpm")) or 0
                    why = f"longest stream {int(m.map['max_run'])} notes at ~{bpm:.0f} BPM (1/4)"
                    maps.append(dataclasses.replace(m, why=why))
                listing = S.MapList(min_notes=low, max_notes=high, maps=map_rows(maps), excluded=picked.excluded)
                if goal == "Comfort":
                    comfortable_maps = listing
                else:
                    practice_maps = listing
    return S.FallBehind(
        available=available,
        start_note=integer(f.start_note) if f else None,
        start_seconds=num(f.start_seconds) if f else None,
        bpm=num(f.bpm) if f else None,
        base_ms=num(f.base_ms) if f else None,
        growth_ms=num(f.growth_ms) if f else None,
        last_note=int(curve["pos"].max()) if curve is not None and len(curve) else None,
        comfort_notes=comfort,
        practice_notes=[int(lo), int(hi)] if lo is not None and hi is not None else None,
        streams=int(f.streams or 0) if f else 0,
        curves=pts,
        by_speed=by_speed,
        by_speed_groups=[S.FallBehindSpeedGroup(**g) for g in speed["groups"]],
        worst_speed=speed["worst"],
        comfortable_maps=comfortable_maps,
        practice_maps=practice_maps,
    )


def _key_group(shares: dict[str, float] | None, presses: int | None, hold_ms: float | None) -> S.KeyGroup:
    shares = shares or {}
    return S.KeyGroup(
        presses=presses or 0,
        shares=[S.KeyShare(key=str(k), share=float(shares[k])) for k in sorted(shares)],
        hold_ms=num(hold_ms),
    )


def tapping(ws: Workspace, p: Profile) -> S.TappingPage:
    t = p.tapping
    kpis = S.TappingKpis(
        ur=num(t.ur),
        ur_single=num(t.ur_single),
        ur_streams=num(t.ur_streams),
        mean_error=num(t.mean_error),
        three_hundred_rate_single=num(t.three_hundred_rate_single),
        alternation_in_streams=num(t.alternation_in_streams),
    )
    h = ws.memo("timing", lambda: charts.timing_histogram(p))
    timing = S.TimingHistogram(
        centers=h["centers"],
        n300=h["counts"][300],
        n100=h["counts"][100],
        n50=h["counts"][50],
        total=float(h["total"]),
        share300=num(h["shares"][300]),
        share100=num(h["shares"][100]),
        share50=num(h["shares"][50]),
        mean=num(h["mean"]),
    )
    st = ws.memo("streams", lambda: charts.stream_time_series(p))
    streams = None
    if st is not None:
        streams = S.StreamsOverTime(
            bands=st["bands"],
            band_width=st["band_width"],
            notes=st["notes"],
            map=_stream_along(st["series"]["map"]),
            session=_stream_along(st["series"]["session"]),
        )
    keys = S.KeyUsage(
        streams=_key_group(t.key_share_streams, t.presses_streams, t.press_ms_streams),
        other=_key_group(t.key_share_other, t.presses_other, t.press_ms_other),
        chatter_per_1000=num(t.chatter_per_1000),
    )
    return S.TappingPage(
        kpis=kpis,
        timing=timing,
        streams_over_time=streams,
        stream_speed=_stream_speed(p),
        fall_behind=ws.memo("fall_behind", lambda: _fall_behind(ws, p)),
        keys=keys,
    )


# ------------------------------------------------------------------ sliders & reading
def _slider_misses(cells) -> S.SliderMisses | None:
    if cells is None:
        return None
    return S.SliderMisses(
        length_top=charts.SLIDER_LEN_TOP,
        speed_top=charts.SLIDER_SPEED_TOP,
        cells=[S.SliderCell(**{k: int(v) for k, v in r.items()}) for r in cells.to_dict("records")],
    )


def sliders_reading(ws: Workspace, p: Profile) -> S.SlidersReadingPage:
    sl, rd, cs = p.sliders, p.reading, p.consistency
    kpis = S.SliderKpis(
        sliders=int(sl.sliders or 0),
        head_miss_rate=num(sl.head_miss_rate),
        break_rate=num(sl.break_rate),
        end_miss_rate=num(sl.end_miss_rate),
    )
    tot = sum(p.slider_breaks.values()) or 1.0
    breaks = [
        S.BreakShare(reason=k, share=float(v) / tot) for k, v in sorted(p.slider_breaks.items(), key=lambda kv: -kv[1])
    ]
    ar = frames.ar_table(p)
    ar_misses = []
    if ar is not None and len(ar):
        ar_misses = [
            S.ArMissRow(ar=str(r["ar_bin"]), miss_rate=num(r["miss_rate"]), objects=float(r["objects"]))
            for r in ar.reset_index().to_dict("records")
        ]
    cells = ws.memo("sliders", lambda: charts.slider_misses(p))
    hits = ws.memo("hits_by_ar", lambda: charts.hits_by_ar(p))
    hits_by_ar = [
        S.HitsByAr(
            ar=float(r["ar"]),
            n=int(r["n"]),
            plays=int(r["plays"]),
            r300=float(r["300"]),
            r100=float(r["100"]),
            r50=float(r["50"]),
            miss=float(r["miss"]),
        )
        for r in hits.to_dict("records")
    ]
    reading = S.ReadingKpis(
        dense_miss_rate=num(rd.dense_miss_rate),
        dense_threshold=num(rd.dense_threshold),
        sparse_miss_rate=num(rd.sparse_miss_rate),
        miss_after_miss_ratio=num(cs.miss_after_miss_ratio),
        end_miss_share=num(cs.end_miss_share),
        end_object_share=num(cs.end_object_share),
    )
    return S.SlidersReadingPage(
        kpis=kpis,
        breaks=breaks,
        ar_misses=ar_misses,
        slider_misses=_slider_misses(cells),
        hits_by_ar=hits_by_ar,
        reading=reading,
    )


def aim_heat(
    ws: Workspace, p: Profile, kind: str, since: dt.datetime | None = None, until: dt.datetime | None = None
) -> S.AimHeat:
    """Of the plays played from ``since`` up to ``until`` (all of them, kept until the profile changes, when nothing
    is limited)."""
    level = p.levels.level_stars
    if since is None and until is None:
        h = ws.memo(f"aim-heat:{kind}", lambda: charts.aim_heat(frames.objects(p), kind, level))
    else:
        h = charts.aim_heat(charts.notes_of_plays(p, (None, None), since, until), kind, level)
    return S.AimHeat(
        kind=kind,
        average=num(h["average"]),
        notes=h["notes"],
        misses=h["misses"],
        plays=h["plays"],
        level=num(level),
        above_level=charts.ABOVE_LEVEL,
        left_out=S.AimHeatLeftOut(
            stream_notes=h["stream_notes"], tapping_misses=h["tapping_misses"], hard_plays=h["hard_plays"]
        ),
        x=[round(float(v), 1) for v in h["x"]],
        y=[round(float(v), 1) for v in h["y"]],
        heat=[round(float(v), 3) for v in h["heat"]],
        ratio=[round(float(v), 2) for v in h["ratio"]],
    )


def over_under(
    ws: Workspace, p: Profile, since: dt.datetime | None = None, until: dt.datetime | None = None
) -> S.AimOverUnder:
    """Of the plays played from ``since`` up to ``until`` (all of them, kept until the profile changes, when nothing
    is limited)."""
    level = p.levels.level_stars
    if since is None and until is None:
        h = ws.memo("aim-over-under", lambda: charts.over_under(frames.objects(p), level))
    else:
        h = charts.over_under(charts.notes_of_plays(p, (None, None), since, until), level)

    def way(d: dict) -> S.AimedWrong:
        return S.AimedWrong(
            average=num(d["average"]),
            misses=d["misses"],
            x=[round(float(v), 1) for v in d["x"]],
            y=[round(float(v), 1) for v in d["y"]],
            heat=[round(float(v), 3) for v in d["heat"]],
            ratio=[round(float(v), 2) for v in d["ratio"]],
            landed_x=[round(float(v), 3) for v in d["landed_x"]],
            landed_y=[round(float(v), 3) for v in d["landed_y"]],
        )

    return S.AimOverUnder(
        jumps=h["jumps"],
        misses=h["misses"],
        beside=h["beside"],
        plays=h["plays"],
        level=num(level),
        above_level=charts.ABOVE_LEVEL,
        hard_plays=h["hard_plays"],
        over=way(h["over"]),
        under=way(h["under"]),
    )


def clicks(
    ws: Workspace,
    p: Profile,
    view: str,
    stars: tuple[float | None, float | None] = (None, None),
    since: dt.datetime | None = None,
    until: dt.datetime | None = None,
) -> Clicks:
    """Of the plays with ``stars`` ★ played from ``since`` up to ``until`` (all of them, kept until the profile
    changes, when nothing is limited)."""
    if stars == (None, None) and since is None and until is None:
        return ws.memo(f"clicks:{view}", lambda: shared_clicks.clicks(frames.objects(p), view))
    return shared_clicks.clicks(charts.notes_of_plays(p, stars, since, until), view)
