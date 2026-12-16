from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, File, UploadFile

from osu_coach.app.deps import WorkspaceDep
from osu_coach.common.errors import responses
from osu_coach.features.map_pool_practice import repository
from osu_coach.features.map_pool_practice import service as svc
from osu_coach.features.map_pool_practice.schemas import PoolDraft, PoolFiles
from osu_coach.infra.uploads import MAX_UPLOAD_BYTES

router = APIRouter(tags=["Map Pool Practice"])


@router.post("/map-pool/files", summary="Read a map pool's .osu / .osz files")
def read_files(files: Annotated[list[UploadFile], File(description=".osu and .osz files")]) -> PoolFiles:
    """Each .osu is one map, each .osz one map with all its osu!standard difficulties; with each difficulty's
    BPM, AR, length and stars with every slot's mod. Nothing is stored. A file no map could be read from is named in
    ``skipped``; a map already read from an earlier file is left out."""
    out: list[tuple[str, bytes | None]] = []
    for f in files:
        data = f.file.read(MAX_UPLOAD_BYTES + 1)
        out.append((f.filename or "file", data if len(data) <= MAX_UPLOAD_BYTES else None))
    return svc.read_files(out)


@router.get("/map-pool/draft", summary="The pool open on the Map Pool Practice page")
def draft(ws: WorkspaceDep) -> PoolDraft:
    """Kept across reloads and restarts; no rows: the page shows the upload view."""
    return repository.load(ws.cache_dir)


@router.put("/map-pool/draft", summary="Keep the pool open on the Map Pool Practice page", responses=responses(422))
def save_draft(req: PoolDraft, ws: WorkspaceDep) -> PoolDraft:
    repository.save(ws.cache_dir, req)
    return req
