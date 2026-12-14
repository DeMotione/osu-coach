from __future__ import annotations

from fastapi import APIRouter

from osu_coach.app.deps import WorkspaceDep
from osu_coach.common.errors import responses
from osu_coach.features.check import service as svc
from osu_coach.features.check.schemas import CheckList, CheckReport, CheckRequest, Playback

router = APIRouter(prefix="/check", tags=["Detailed Map Analysis"])


@router.get("/replays", summary="Replays to check (newest first)", responses=responses(404, 409, 422))
def replays(ws: WorkspaceDep, path: str | None = None, only_map: bool = False, q: str | None = None) -> CheckList:
    """Without a scan, the newest replays of the osu! installs on this computer are read. ``path``: a replay opened
    from another page or uploaded (always listed); ``only_map``: only the plays of that replay's map; ``q``: only the
    replays whose map title holds all its words, searched through every replay (not only the newest)."""
    return svc.replay_list(ws, path, only_map, q)


@router.post("/report", summary="Check one replay", responses=responses(404, 409, 422))
def report(req: CheckRequest, ws: WorkspaceDep) -> CheckReport:
    """Every miss and combo break with its map time, where they cluster, the timing through the map and how the play
    compares with your other plays of the map. The play is saved in the progress history."""
    return svc.report(ws, req.path, req.online)


@router.post("/playback", summary="Watch one replay", responses=responses(404, 409, 422))
def playback(req: CheckRequest, ws: WorkspaceDep) -> Playback:
    """The replay to watch on the map: the notes as they were played, the cursor frame by frame, how each note was
    judged, and the misses, slider breaks and missed slider ends to jump to."""
    return svc.playback(ws, req.path, req.online)
