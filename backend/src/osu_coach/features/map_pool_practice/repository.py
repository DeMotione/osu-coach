"""Map Pool Practice's files in the data folder: ``map_pool_draft.json``, the pool open on the page (kept across
reloads and restarts), and ``map_pools.json``, the saved pools. A missing or broken file is no pool."""

from __future__ import annotations

import json
import os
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
