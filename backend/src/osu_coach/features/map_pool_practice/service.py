"""Reading a map pool's files: each .osu is one map with one difficulty, each .osz one map with all its osu!standard
difficulties. Star ratings come from rosu-pp, asked the same way as for the bundled variant table
(``infra/variant_table.py``): lazer's calculation, DT at 1.5×."""

from __future__ import annotations

import io
import zipfile

from osu_coach.domain.numeric.values import finite_or_none
from osu_coach.domain.replays.models import MOD_BITS
from osu_coach.features.map_pool_practice.schemas import PoolDifficulty, PoolFiles, PoolMap, PoolStars
from osu_coach.infra.beatmaps import difficulty
from osu_coach.infra.beatmaps.parser import parse_beatmap_bytes

MAX_OSU_BYTES = 8 * 1024 * 1024  # an .osu inside an .osz larger than this is not a map (and not unpacked)
MAX_OSU_IN_OSZ = 64

# the slot's mod -> (mod bits, clock rate) given to rosu
_MODS = {"nm": (0, 1.0), "hr": (MOD_BITS["HR"], 1.0), "hd": (MOD_BITS["HD"], 1.0), "dt": (MOD_BITS["DT"], 1.5)}


def _stars(raw: bytes) -> PoolStars:
    parsed = difficulty.parse_map(raw)
    out: dict[str, float | None] = {}
    for key, (mods, rate) in _MODS.items():
        if parsed is None:
            out[key] = None
            continue
        stars = finite_or_none(difficulty.attributes(raw, mods, rate=rate, lazer=True, parsed_map=parsed).get("stars"))
        out[key] = round(stars, 2) if stars is not None and stars > 0 else None
    return PoolStars(**out)


def read_difficulty(raw: bytes) -> tuple[str, str, PoolDifficulty] | None:
    """(artist, title, the difficulty) of one .osu file; None if it is not an osu!standard map with objects."""
    try:
        bm = parse_beatmap_bytes(raw)
    except Exception:  # noqa: BLE001 - a broken file is skipped
        return None
    if bm.mode != 0 or not bm.objects or not (bm.title or bm.artist):
        return None
    diff = PoolDifficulty(
        md5=bm.md5,
        name=bm.version_name,
        bpm=round(bm.main_bpm(), 2),
        ar=bm.ar,
        length=round(bm.drain_seconds, 3),
        stars=_stars(raw),
    )
    return bm.artist, bm.title, diff


def _osu_files_in(data: bytes) -> list[bytes]:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            entries = [i for i in z.infolist() if i.filename.lower().endswith(".osu") and i.file_size <= MAX_OSU_BYTES]
            return [z.read(i) for i in entries[:MAX_OSU_IN_OSZ]]
    except (zipfile.BadZipFile, OSError, RuntimeError, ValueError, EOFError):
        return []


def read_map(name: str, data: bytes) -> PoolMap | None:
    """The map of one uploaded file, or None if none could be read from it."""
    lower = name.lower()
    if lower.endswith(".osu"):
        raws = [data]
    elif lower.endswith(".osz"):
        raws = _osu_files_in(data)
    else:
        return None
    found = [d for d in (read_difficulty(r) for r in raws) if d is not None]
    if not found:
        return None
    seen: set[str] = set()
    diffs = []
    for _, _, d in found:
        if d.md5 not in seen:
            seen.add(d.md5)
            diffs.append(d)
    diffs.sort(key=lambda d: -(d.stars.nm or 0.0))
    artist, title, _ = found[0]
    return PoolMap(artist=artist, title=title, difficulties=diffs)


def read_files(files: list[tuple[str, bytes | None]]) -> PoolFiles:
    """Every file's map, in the order given; a map whose difficulties all came in an earlier file is left out.
    ``None`` bytes: the file was too large to read."""
    maps: list[PoolMap] = []
    skipped: list[str] = []
    seen: set[str] = set()
    for name, data in files:
        found = read_map(name, data) if data is not None else None
        if found is None:
            skipped.append(name)
            continue
        md5s = {d.md5 for d in found.difficulties}
        if md5s <= seen:
            continue  # the same map twice
        seen |= md5s
        maps.append(found)
    return PoolFiles(maps=maps, skipped=skipped)
