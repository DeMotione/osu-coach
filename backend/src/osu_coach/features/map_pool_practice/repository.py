"""Map Pool Practice's files in the data folder: ``map_pool_draft.json``, the pool open on the page (kept across
reloads and restarts), ``map_pools.json``, the saved pools, and ``map_pool_images/``, the maps' background images.
A missing or broken file is no pool."""

from __future__ import annotations

import hashlib
import json
import os
import re
import threading
import uuid
from pathlib import Path

from pydantic import BaseModel, ValidationError

from osu_coach.common.errors import NotFound
from osu_coach.features.map_pool_practice.schemas import PoolDraft, SavedPool, SavePool

DRAFT_FILE = "map_pool_draft.json"
POOLS_FILE = "map_pools.json"
_pools_lock = threading.Lock()  # one change of the saved pools at a time (read, change, write)


class _Pools(BaseModel):
    pools: list[SavedPool] = []


def _write(path: Path, data: BaseModel) -> None:
    """Written whole and then swapped in, so a crash never leaves half a file."""
    tmp = path.with_name(f"{path.name}.tmp")
    tmp.write_text(json.dumps(data.model_dump(mode="json"), ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, path)


# ------------------------------------------------------------------ the open pool
def load(cache_dir: Path) -> PoolDraft:
    try:
        return PoolDraft.model_validate_json((cache_dir / DRAFT_FILE).read_bytes())
    except (OSError, ValueError, ValidationError):
        return PoolDraft()


def save(cache_dir: Path, draft: PoolDraft) -> None:
    _write(cache_dir / DRAFT_FILE, draft)


# ------------------------------------------------------------------ background images
IMAGES_DIR = "map_pool_images"
IMAGE_TYPES = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png"}
_IMAGE_NAME = re.compile(r"^[0-9a-f]{40}\.(jpg|jpeg|png)$")


def save_image(cache_dir: Path, data: bytes, suffix: str) -> str | None:
    """Keeps a map's background image in ``map_pool_images/`` and returns its name: the hash of its bytes, so the
    same image is kept once and a saved pool keeps finding it after a restart."""
    if suffix not in IMAGE_TYPES or not data:
        return None
    name = f"{hashlib.sha1(data).hexdigest()}{suffix}"
    folder = cache_dir / IMAGES_DIR
    path = folder / name
    if not path.exists():
        folder.mkdir(parents=True, exist_ok=True)
        tmp = folder / f"{name}.tmp"
        tmp.write_bytes(data)
        os.replace(tmp, path)
    return name


def image_path(cache_dir: Path, name: str) -> Path:
    """Where a kept image is; only names :func:`save_image` gives are accepted."""
    path = cache_dir / IMAGES_DIR / name
    if not _IMAGE_NAME.match(name) or not path.is_file():
        raise NotFound("This map image isn't kept.", "image_not_found")
    return path


# ------------------------------------------------------------------ the pool maps' .osu files
OSU_DIR = "map_pool_maps"
_MD5 = re.compile(r"^[0-9a-f]{32}$")


def save_osu(cache_dir: Path, md5: str, raw: bytes) -> None:
    """Keeps a pool map's .osu (``map_pool_maps/<md5>.osu``): the search measures its patterns from it."""
    if not _MD5.match(md5):
        return
    folder = cache_dir / OSU_DIR
    path = folder / f"{md5}.osu"
    if path.exists():
        return
    folder.mkdir(parents=True, exist_ok=True)
    tmp = folder / f"{md5}.osu.tmp"
    tmp.write_bytes(raw)
    os.replace(tmp, path)


def load_osu(cache_dir: Path, md5: str) -> bytes | None:
    """A kept .osu; None if it isn't kept (a pool read before they were)."""
    if not _MD5.match(md5):
        return None
    try:
        return (cache_dir / OSU_DIR / f"{md5}.osu").read_bytes()
    except OSError:
        return None


# ------------------------------------------------------------------ saved pools
def _load_pools(cache_dir: Path) -> list[SavedPool]:
    try:
        return _Pools.model_validate_json((cache_dir / POOLS_FILE).read_bytes()).pools
    except (OSError, ValueError, ValidationError):
        return []


def list_pools(cache_dir: Path) -> list[SavedPool]:
    """In the order they were first saved."""
    return _load_pools(cache_dir)


def get_pool(cache_dir: Path, pool_id: str) -> SavedPool:
    for pool in _load_pools(cache_dir):
        if pool.id == pool_id:
            return pool
    raise NotFound("This map pool isn't saved (any more).", "pool_not_found")


def create_pool(cache_dir: Path, req: SavePool) -> SavedPool:
    pool = SavedPool(id=uuid.uuid4().hex, **req.model_dump())
    with _pools_lock:
        _write(cache_dir / POOLS_FILE, _Pools(pools=[*_load_pools(cache_dir), pool]))
    return pool


def update_pool(cache_dir: Path, pool_id: str, req: SavePool) -> SavedPool:
    """The pool keeps its id and its place in the list; name, maps, difficulties and slots are the new ones."""
    pool = SavedPool(id=pool_id, **req.model_dump())
    with _pools_lock:
        pools = _load_pools(cache_dir)
        if not any(p.id == pool_id for p in pools):
            raise NotFound("This map pool isn't saved (any more).", "pool_not_found")
        _write(cache_dir / POOLS_FILE, _Pools(pools=[pool if p.id == pool_id else p for p in pools]))
    return pool


def delete_pool(cache_dir: Path, pool_id: str) -> None:
    with _pools_lock:
        pools = _load_pools(cache_dir)
        kept = [p for p in pools if p.id != pool_id]
        if len(kept) == len(pools):
            raise NotFound("This map pool isn't saved (any more).", "pool_not_found")
        _write(cache_dir / POOLS_FILE, _Pools(pools=kept))
