from __future__ import annotations

from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, File, UploadFile
from fastapi.responses import FileResponse

from osu_coach.app.deps import WorkspaceDep
from osu_coach.common.errors import responses
from osu_coach.features.map_pool_practice import repository, search
from osu_coach.features.map_pool_practice import service as svc
from osu_coach.features.map_pool_practice.schemas import (
    PoolDraft,
    PoolFiles,
    SavedPool,
    SavedPoolSummary,
    SavePool,
    SimilarMaps,
    SimilarRequest,
)
from osu_coach.infra.uploads import MAX_UPLOAD_BYTES

router = APIRouter(tags=["Map Pool Practice"])


@router.post("/map-pool/files", summary="Read a map pool's .osu / .osz files")
def read_files(
    files: Annotated[list[UploadFile], File(description=".osu and .osz files")], ws: WorkspaceDep
) -> PoolFiles:
    """Each .osu is one map, each .osz one map with all its osu!standard difficulties; with each difficulty's
    BPM, AR, length, stars with every slot's mod and background image. Only the images are kept (the maps are kept
    with the pool). A file no map could be read from is named in ``skipped``; a map already read from an earlier file
    is left out."""
    out: list[tuple[str, bytes | None]] = []
    for f in files:
        data = f.file.read(MAX_UPLOAD_BYTES + 1)
        out.append((f.filename or "file", data if len(data) <= MAX_UPLOAD_BYTES else None))
    library = ws.library

    def find_local(md5: str) -> Path | None:
        """The .osu in osu!stable's Songs folder, from the last scan (lazer's files don't keep image names)."""
        path = library.maps.get(md5) if library is not None else None
        return Path(path) if path else None

    return svc.read_files(
        out,
        lambda data, suffix: repository.save_image(ws.cache_dir, data, suffix),
        find_local,
        lambda md5, raw: repository.save_osu(ws.cache_dir, md5, raw),
    )


@router.get("/map-pool/images/{name}", summary="A map's background image", responses=responses(404))
def image(name: str, ws: WorkspaceDep) -> FileResponse:
    path = repository.image_path(ws.cache_dir, name)
    return FileResponse(
        path,
        media_type=repository.IMAGE_TYPES[path.suffix],
        headers={"Cache-Control": "max-age=31536000, immutable"},  # named by its bytes: never changes
    )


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


@router.post("/map-pool/similar", summary="Maps that play like a map of the pool", responses=responses(422, 503))
def similar(req: SimilarRequest, ws: WorkspaceDep) -> SimilarMaps:
    """From the bundled pool, in the slot's mod (read from the table of maps with mods): the same AR, a similar BPM
    and star rating, ranked by how close they are and how they fit your skill ratings (your rating engine's)."""
    return search.similar(ws, req)
