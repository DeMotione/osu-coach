from __future__ import annotations

from fastapi import APIRouter
from fastapi.responses import FileResponse

from osu_coach.app.deps import WorkspaceDep
from osu_coach.common.errors import responses
from osu_coach.common.jobs import job_view
from osu_coach.features.check import service as svc
from osu_coach.features.check.schemas import CheckList, CheckReport, CheckRequest, MusicJob, Playback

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


@router.get(
    "/background",
    summary="The background image of a replay's map",
    response_class=FileResponse,
    responses={**responses(404, 409), 200: {"content": {"image/jpeg": {}, "image/png": {}}}},
)
def background(path: str, ws: WorkspaceDep) -> FileResponse:
    """Read from the map's folder (osu!stable's Songs): nothing is copied or downloaded. 404 ``no_background``: none
    on this computer (osu!lazer keeps it under a hashed name, a downloaded map has none)."""
    return FileResponse(svc.background(ws, path), headers={"Cache-Control": "private, max-age=86400"})


@router.get(
    "/audio",
    summary="The music of a replay's map",
    response_class=FileResponse,
    responses={**responses(404, 409), 200: {"content": {"audio/mpeg": {}, "audio/ogg": {}}}},
)
def audio(path: str, ws: WorkspaceDep) -> FileResponse:
    """Read from the map's folder (osu!stable's Songs), or the copy POST /api/check/music downloaded, in parts as the
    player asks (Range). 404 ``no_audio``: none on this computer (osu!lazer keeps it under a hashed name)."""
    return FileResponse(svc.audio(ws, path), headers={"Cache-Control": "private, max-age=86400"})


@router.post(
    "/music",
    summary="Download the music of a replay's map (background job)",
    status_code=202,
    responses=responses(404, 409),
)
def download_music(req: CheckRequest, ws: WorkspaceDep) -> MusicJob:
    """For a map whose music isn't on this computer (osu!lazer's): its beatmap set is downloaded from a mirror and
    only the song is kept, with the last heard few (250 MB at most). 409 ``offline`` when downloads are off."""
    set_id, name = svc.music_to_download(ws, req.path, req.online)  # refused before a job starts
    return job_view(
        MusicJob,
        ws.jobs.start(
            "map_music",
            "Downloading the map's music",
            lambda report: svc.download_music(ws, set_id, name, report),
            exclusive=False,
        ),
    )
