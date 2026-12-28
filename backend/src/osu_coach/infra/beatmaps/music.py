"""The maps' music for the replay player (#199), when it isn't on this computer (osu!lazer keeps it in its own
database, under hashed names): the beatmapset is downloaded once from a mirror, only its song is kept, and the songs
kept here stay under :data:`CAP_BYTES` (the least recently heard go first)."""

from __future__ import annotations

import os
import shutil
import threading
import zipfile
from pathlib import Path, PurePosixPath

from osu_coach.infra.beatmaps import sources

FOLDER = "music"
CAP_BYTES = 250 * 1024 * 1024  # some 40-60 songs
MAX_SONG_BYTES = 60 * 1024 * 1024  # a song bigger than this in a set is not a song
SOUNDS = (".mp3", ".ogg", ".wav")

_lock = threading.Lock()


def _folder(cache_dir: Path) -> Path:
    return Path(cache_dir) / FOLDER


def _suffix(name: str | None) -> str | None:
    suffix = PurePosixPath((name or "").replace("\\", "/")).suffix.lower()
    return suffix if suffix in SOUNDS else None


def kept(cache_dir: Path, set_id: int, name: str | None) -> Path | None:
    """The song ``name`` of the beatmapset ``set_id`` when it is kept here (it counts as heard now), else None."""
    suffix = _suffix(name)
    if set_id <= 0 or suffix is None:
        return None
    path = _folder(cache_dir) / f"{set_id}{suffix}"
    if not path.is_file():
        return None
    try:
        os.utime(path)  # heard: the last to go
    except OSError:
        pass
    return path


def extract_song(osz: Path, name: str, dest: Path) -> bool:
    """Copy the file ``name`` (any case, either slash) out of the .osz ``osz`` to ``dest``; False when it isn't
    there, is too big, or the file isn't a zip."""
    wanted = name.replace("\\", "/").lower()
    try:
        with zipfile.ZipFile(osz) as z:
            member = next((m for m in z.infolist() if m.filename.replace("\\", "/").lower() == wanted), None)
            if member is None or member.is_dir() or member.file_size > MAX_SONG_BYTES:
                return False
            tmp = dest.with_name(dest.name + ".part")
            with z.open(member) as src, open(tmp, "wb") as out:
                shutil.copyfileobj(src, out)
            tmp.replace(dest)
            return True
    except (OSError, zipfile.BadZipFile):
        return False


def trim(folder: Path, cap: int = CAP_BYTES, keep: Path | None = None) -> None:
    """Delete the least recently heard songs of ``folder`` until they fit in ``cap`` bytes (never ``keep``)."""
    songs = []
    for p in folder.glob("*"):
        if p.is_file() and p.suffix.lower() in SOUNDS:
            try:
                st = p.stat()
            except OSError:
                continue
            songs.append((st.st_mtime, st.st_size, p))
    total = sum(size for _, size, _ in songs)
    for _, size, p in sorted(songs, key=lambda s: s[0]):
        if total <= cap:
            break
        if keep is not None and p == keep:
            continue
        try:
            p.unlink()
            total -= size
        except OSError:
            pass


def fetch(cache_dir: Path, set_id: int, name: str | None, stop: threading.Event | None = None) -> Path | None:
    """The song ``name`` of the beatmapset ``set_id``: kept already, or downloaded (the whole set, from a mirror),
    taken out of it and kept; None when no mirror has the set or the song isn't in it."""
    if set_id <= 0 or not name or _suffix(name) is None:
        return None
    with _lock:  # one download of a set at a time, and the second asker finds it kept
        found = kept(cache_dir, set_id, name)
        if found is not None:
            return found
        folder = _folder(cache_dir)
        work = folder / ".download"
        try:
            osz = sources.download_osz(set_id, work, stop=stop)
            if osz is None:
                return None
            dest = folder / f"{set_id}{_suffix(name)}"
            ok = extract_song(osz, name, dest)
        finally:
            shutil.rmtree(work, ignore_errors=True)
        if not ok:
            return None
        trim(folder, keep=dest)
        return dest
