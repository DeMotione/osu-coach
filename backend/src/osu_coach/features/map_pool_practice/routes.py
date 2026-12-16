from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, File, UploadFile

from osu_coach.app.deps import WorkspaceDep
from osu_coach.common.errors import responses
from osu_coach.features.map_pool_practice import repository
from osu_coach.features.map_pool_practice import service as svc
from osu_coach.features.map_pool_practice.schemas import (
    PoolDraft,
    PoolFiles,
    SavedPool,
    SavedPoolSummary,
    SavePool,
)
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


@router.get("/map-pools", summary="The saved map pools")
def pools(ws: WorkspaceDep) -> list[SavedPoolSummary]:
    """Names only, in the order they were first saved; ``GET /api/map-pools/{id}`` has a pool's maps."""
    return [SavedPoolSummary(id=p.id, name=p.name) for p in repository.list_pools(ws.cache_dir)]


@router.get("/map-pools/{pool_id}", summary="A saved map pool", responses=responses(404))
def pool(pool_id: str, ws: WorkspaceDep) -> SavedPool:
    return repository.get_pool(ws.cache_dir, pool_id)


@router.post("/map-pools", summary="Save a map pool", status_code=201, responses=responses(422))
def create_pool(req: SavePool, ws: WorkspaceDep) -> SavedPool:
    """A new pool in the list, whether or not every map has a slot yet."""
    return repository.create_pool(ws.cache_dir, req)


@router.put("/map-pools/{pool_id}", summary="Save a saved map pool again", responses=responses(404, 422))
def update_pool(pool_id: str, req: SavePool, ws: WorkspaceDep) -> SavedPool:
    """The pool is changed in place, also under a new name: no copy is made."""
    return repository.update_pool(ws.cache_dir, pool_id, req)


@router.delete("/map-pools/{pool_id}", summary="Remove a saved map pool", status_code=204, responses=responses(404))
def delete_pool(pool_id: str, ws: WorkspaceDep) -> None:
    repository.delete_pool(ws.cache_dir, pool_id)
