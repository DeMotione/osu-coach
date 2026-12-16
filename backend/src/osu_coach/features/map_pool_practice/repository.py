"""``map_pool_draft.json`` in the data folder: the pool open on the Map Pool Practice page, kept across reloads and
restarts. A missing or broken file is an empty pool (the upload view)."""

from __future__ import annotations

import json
import os
from pathlib import Path

from pydantic import ValidationError

from osu_coach.features.map_pool_practice.schemas import PoolDraft

FILE = "map_pool_draft.json"


def load(cache_dir: Path) -> PoolDraft:
    try:
        return PoolDraft.model_validate_json((cache_dir / FILE).read_bytes())
    except (OSError, ValueError, ValidationError):
        return PoolDraft()


def save(cache_dir: Path, draft: PoolDraft) -> None:
    """Written whole and then swapped in, so a crash never leaves half a file."""
    tmp = cache_dir / f"{FILE}.tmp"
    tmp.write_text(json.dumps(draft.model_dump(mode="json"), ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, cache_dir / FILE)
