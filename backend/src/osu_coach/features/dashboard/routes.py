"""The analysis svc. All of them answer 409 ``no_profile`` before replays were analysed; while the last session is
restored at start-up, a page of its snapshot is answered instead (``snapshot_route``)."""

from __future__ import annotations

import datetime as dt
from typing import Annotated, Literal

from fastapi import APIRouter, Query

from osu_coach.app.deps import ProfileDep, WorkspaceDep
from osu_coach.common.clicks import Clicks
from osu_coach.common.errors import Invalid, responses
from osu_coach.features.dashboard import service as svc
from osu_coach.features.dashboard.schemas import (
    AimHeat,
    AimOverUnder,
    AimPage,
    AnalysedReplay,
    Overview,
    ProfileSummary,
    SlidersReadingPage,
    TappingPage,
)
from osu_coach.features.dashboard.snapshot_route import SnapshotRoute

# at start-up the pages of the last completed analysis are answered at once (#97)
router = APIRouter(prefix="/profile", tags=["Analysis"], responses=responses(409), route_class=SnapshotRoute)


@router.get("/summary", summary="Player, replays and level of the current analysis")
def summary(ws: WorkspaceDep, p: ProfileDep) -> ProfileSummary:
    return svc.summary(ws, p)


@router.get("/replays", summary="The analysed replays (newest first)")
def replays(p: ProfileDep) -> list[AnalysedReplay]:
    return svc.analysed_replays(p)


@router.get("/overview", summary="Overview: level, skills, miss causes, top tips")
def overview(p: ProfileDep) -> Overview:
    return svc.overview(p)


@router.get("/aim", summary="Aim: quadrants, directions, distances, calibration")
def aim(ws: WorkspaceDep, p: ProfileDep) -> AimPage:
    return svc.aim(ws, p)


@router.get("/aim-heat", summary="Where on the playfield you miss", responses=responses(422))
def aim_heat(
    ws: WorkspaceDep,
    p: ProfileDep,
    kind: Literal["misses", "slider_ends"] = "misses",
    since: dt.datetime | None = None,
    until: dt.datetime | None = None,
) -> AimHeat:
    """``misses``: the share of the notes at each spot you missed; ``slider_ends``: the share of the slider ends there
    you missed (of the sliders whose head you hit). Only the plays played from ``since`` up to ``until`` (not
    included; ISO 8601, UTC without an offset) count; each is open when left out."""
    if since is not None and until is not None and _utc(since) >= _utc(until):
        raise Invalid("The first day is after the last.", "invalid_date_range")
    return svc.aim_heat(ws, p, kind, since, until)


@router.get("/aim-over-under", summary="Which jumps you overaim and underaim", responses=responses(422))
def aim_over_under(
    ws: WorkspaceDep, p: ProfileDep, since: dt.datetime | None = None, until: dt.datetime | None = None
) -> AimOverUnder:
    """The jumps you miss with your click past the note (``over``) and short of it (``under``), by the movement they
    ask for. Only the plays played from ``since`` up to ``until`` (not included; ISO 8601, UTC without an offset)
    count; each is open when left out."""
    if since is not None and until is not None and _utc(since) >= _utc(until):
        raise Invalid("The first day is after the last.", "invalid_date_range")
    return svc.over_under(ws, p, since, until)


@router.get("/clicks", summary="Where your clicks land", responses=responses(422))
def clicks(
    ws: WorkspaceDep,
    p: ProfileDep,
    view: Literal["screen", "movement"] = "screen",
    stars_min: Annotated[float | None, Query(ge=0)] = None,
    stars_max: Annotated[float | None, Query(ge=0)] = None,
    since: dt.datetime | None = None,
    until: dt.datetime | None = None,
) -> Clicks:
    """``screen``: as on screen (a constant offset shows); ``movement``: jumps only, turned so every jump goes right
    (over / undershoot). Only the plays rated ``stars_min``–``stars_max`` ★ (both included) and played from
    ``since`` up to ``until`` (not included; ISO 8601, UTC without an offset) count; each is open when left out."""
    if stars_min is not None and stars_max is not None and stars_min > stars_max:
        raise Invalid("The lowest star rating is above the highest.", "invalid_star_range")
    if since is not None and until is not None and _utc(since) >= _utc(until):
        raise Invalid("The first day is after the last.", "invalid_date_range")
    return svc.clicks(ws, p, view, (stars_min, stars_max), since, until)


def _utc(t: dt.datetime) -> dt.datetime:
    return t.replace(tzinfo=dt.UTC) if t.tzinfo is None else t


@router.get("/tapping", summary="Tapping: timing, stream speed, stamina, keys")
def tapping(ws: WorkspaceDep, p: ProfileDep) -> TappingPage:
    return svc.tapping(ws, p)


@router.get("/sliders-reading", summary="Sliders & Reading")
def sliders_reading(ws: WorkspaceDep, p: ProfileDep) -> SlidersReadingPage:
    return svc.sliders_reading(ws, p)
