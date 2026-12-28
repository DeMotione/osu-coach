from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, File, UploadFile
from fastapi.responses import FileResponse

from osu_coach.app.deps import WorkspaceDep
from osu_coach.common.errors import NotFound, responses
from osu_coach.features.skins import service as svc
from osu_coach.features.skins.schemas import Skin, SkinChoice, SkinList
from osu_coach.infra import skins

router = APIRouter(prefix="/skins", tags=["Skins"])

MEDIA = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".wav": "audio/wav",
    ".ogg": "audio/ogg",
    ".mp3": "audio/mpeg",
}


@router.get("", summary="The skins the replay player can draw with")
def listing(ws: WorkspaceDep) -> SkinList:
    """The skins imported, osu!stable's Skins folder and the skins exported in osu!lazer (Settings → Skin → Export;
    lazer keeps its skins in its own database, so a skin is read from its export)."""
    return svc.listing(ws)


@router.put("/chosen", summary="Draw the replays with a skin", responses=responses(422))
def choose(req: SkinChoice, ws: WorkspaceDep) -> SkinList:
    return svc.choose(ws, req.ref)


@router.post("/uploads", summary="Add a skin (.osk) and draw with it", status_code=201, responses=responses(422))
def upload(file: Annotated[UploadFile, File(description="An osu! skin (.osk)")], ws: WorkspaceDep) -> SkinList:
    return svc.upload(ws, file.filename or "skin.osk", file.file.read(svc.MAX_OSK_BYTES + 1))


@router.get("/chosen", summary="The skin the replays are drawn with (null: osu! coach's own look)")
def chosen(ws: WorkspaceDep) -> Skin | None:
    return svc.chosen(ws)


@router.get("/{sid}/files/{name}", summary="An image or sound of an imported skin", responses=responses(404))
def file(sid: str, name: str, ws: WorkspaceDep) -> FileResponse:
    path = skins.skin_file(ws.cache_dir, sid, name)
    if path is None or path.suffix.lower() not in MEDIA:
        raise NotFound("No such skin file.", "skin_file_not_found")
    return FileResponse(path, media_type=MEDIA[path.suffix.lower()], headers={"Cache-Control": "no-cache"})
