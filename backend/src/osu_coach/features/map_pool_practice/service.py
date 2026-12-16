"""Reading a map pool's files: each .osu is one map with one difficulty, each .osz one map with all its osu!standard
difficulties. Star ratings come from rosu-pp, asked the same way as for the bundled variant table
(``infra/variant_table.py``): lazer's calculation, DT at 1.5×. Each difficulty's background image (named in its
[Events]) is taken from the .osz, or for a single .osu from the folder it has in osu!stable's Songs, and kept by
``store_image`` (``repository.save_image``)."""

from __future__ import annotations

import hashlib
import io
import zipfile
from collections.abc import Callable
from pathlib import Path, PurePosixPath

from osu_coach.domain.numeric.values import finite_or_none
from osu_coach.domain.replays.models import MOD_BITS
from osu_coach.features.map_pool_practice.schemas import PoolDifficulty, PoolFiles, PoolMap, PoolStars
from osu_coach.infra.beatmaps import difficulty
from osu_coach.infra.beatmaps.parser import parse_beatmap_bytes

MAX_OSU_BYTES = 8 * 1024 * 1024  # an .osu inside an .osz larger than this is not a map (and not unpacked)
MAX_OSU_IN_OSZ = 64
MAX_IMAGE_BYTES = 20 * 1024 * 1024
IMAGE_SUFFIXES = (".jpg", ".jpeg", ".png")

# (image bytes, suffix) -> the stored image's name; and a .osu's md5 -> where it is in the osu! library, if found
StoreImage = Callable[[bytes, str], str | None]
FindLocal = Callable[[str], Path | None]
KeepOsu = Callable[[str, bytes], None]  # (md5, the .osu): kept for the search to measure its patterns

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


def background_name(raw: bytes) -> str | None:
    """The background image the .osu names in [Events] (``0,0,"bg.jpg",0,0``), as a path with forward slashes."""
    section = ""
    for line in raw.decode("utf-8-sig", errors="replace").splitlines():
        s = line.strip()
        if s.startswith("[") and s.endswith("]"):
            if section == "Events":
                break
            section = s[1:-1]
        elif section == "Events" and not s.startswith("//"):
            parts = s.split(",")
            if len(parts) >= 3 and parts[0].strip() in ("0", "Background"):
                name = parts[2].strip().strip('"').replace("\\", "/").strip()
                return name or None
    return None


def _image_suffix(name: str) -> str | None:
    suffix = PurePosixPath(name.lower()).suffix
    return suffix if suffix in IMAGE_SUFFIXES else None


def read_difficulty(raw: bytes, image: str | None = None) -> tuple[str, str, PoolDifficulty] | None:
    """(artist, title, the difficulty) of one .osu file; None if it is not an osu!standard map with objects.
    ``image``: the stored background image's name."""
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
        image=image,
    )
    return bm.artist, bm.title, diff


def _osz_difficulties(data: bytes, store_image: StoreImage) -> list[tuple[bytes, str | None]]:
    """Each .osu in the .osz with its stored background image (names matched ignoring case: they don't always
    match the file's)."""
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            entries = {i.filename.replace("\\", "/").lower(): i for i in z.infolist() if not i.is_dir()}
            osus = [i for n, i in entries.items() if n.endswith(".osu") and i.file_size <= MAX_OSU_BYTES]
            stored: dict[str, str | None] = {}
            out = []
            for info in osus[:MAX_OSU_IN_OSZ]:
                raw = z.read(info)
                image = None
                if (name := background_name(raw)) and (suffix := _image_suffix(name)):
                    key = name.lower().removeprefix("./")
                    if key not in stored:
                        found = entries.get(key)
                        ok = found is not None and found.file_size <= MAX_IMAGE_BYTES
                        stored[key] = store_image(z.read(found), suffix) if ok else None
                    image = stored[key]
                out.append((raw, image))
            return out
    except (zipfile.BadZipFile, OSError, RuntimeError, ValueError, EOFError):
        return []


def _local_image(raw: bytes, find_local: FindLocal, store_image: StoreImage) -> str | None:
    """A single .osu's background: from the folder the same map has in the osu! library, if it was found there."""
    name = background_name(raw)
    suffix = _image_suffix(name) if name else None
    if not name or not suffix:
        return None
    path = find_local(hashlib.md5(raw).hexdigest())
    if path is None:
        return None
    folder = path.parent
    try:
        wanted = name.lower()
        for candidate in folder.rglob("*") if "/" in name else folder.iterdir():
            rel = candidate.relative_to(folder).as_posix().lower()
            if rel == wanted and candidate.is_file() and candidate.stat().st_size <= MAX_IMAGE_BYTES:
                return store_image(candidate.read_bytes(), suffix)
    except OSError:
        return None
    return None


def read_map(
    name: str, data: bytes, store_image: StoreImage, find_local: FindLocal, keep_osu: KeepOsu | None = None
) -> PoolMap | None:
    """The map of one uploaded file, or None if none could be read from it."""
    lower = name.lower()
    if lower.endswith(".osu"):
        pairs = [(data, _local_image(data, find_local, store_image))]
    elif lower.endswith(".osz"):
        pairs = _osz_difficulties(data, store_image)
    else:
        return None
    found = []
    for raw, image in pairs:
        read = read_difficulty(raw, image)
        if read is not None:
            found.append(read)
            if keep_osu is not None:
                keep_osu(read[2].md5, raw)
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


def _no_image(data: bytes, suffix: str) -> str | None:
    return None


def _nowhere(md5: str) -> Path | None:
    return None


def _forget(md5: str, raw: bytes) -> None:
    return None


def read_files(
    files: list[tuple[str, bytes | None]],
    store_image: StoreImage = _no_image,
    find_local: FindLocal = _nowhere,
    keep_osu: KeepOsu = _forget,
) -> PoolFiles:
    """Every file's map, in the order given; a map whose difficulties all came in an earlier file is left out.
    ``None`` bytes: the file was too large to read."""
    maps: list[PoolMap] = []
    skipped: list[str] = []
    seen: set[str] = set()
    for name, data in files:
        found = read_map(name, data, store_image, find_local, keep_osu) if data is not None else None
        if found is None:
            skipped.append(name)
            continue
        md5s = {d.md5 for d in found.difficulties}
        if md5s <= seen:
            continue  # the same map twice
        seen |= md5s
        maps.append(found)
    return PoolFiles(maps=maps, skipped=skipped)
