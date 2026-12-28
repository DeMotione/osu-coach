"""osu! skins for the replay player (#199), kept in the data folder's ``skins`` folder.

A skin comes from an osu!stable install (``<root>/Skins/<name>/``), from osu!lazer (lazer keeps its skins in its own
database: a skin exported in lazer lands as ``<data>/exports/<name>.osk``) or from an ``.osk`` file the player adds.
Importing copies only what the player draws (the circles, numbers, slider ball, cursor, judgements …; the ``@2x``
image when there is one) under fixed names, with ``skin.ini`` read into ``meta.json``: a skin's folder never holds
anything else, and a file is only ever served from that folder's own listing.
"""

from __future__ import annotations

import hashlib
import io
import json
import re
import zipfile
from dataclasses import dataclass
from pathlib import Path

from osu_coach.common.errors import Invalid
from osu_coach.infra.replays.detect import Install

# what the player draws, by the names osu! gives them (an animated element's first frame stands for it)
ELEMENTS = (
    "hitcircle", "hitcircleoverlay", "approachcircle", "sliderstartcircle", "sliderstartcircleoverlay",
    "sliderendcircle", "sliderendcircleoverlay", "sliderb", "sliderfollowcircle", "reversearrow", "followpoint",
    "cursor", "cursortrail", "cursormiddle", "hit0", "hit50", "hit100", "hit300",
)  # fmt: skip
ANIMATED = {"hitcircleoverlay", "sliderb", "sliderfollowcircle", "followpoint", "hit0", "hit50", "hit100", "hit300"}
IMAGE_SUFFIXES = (".png", ".jpg", ".jpeg")
SAMPLES = ("normal-hitnormal",)  # the sound of a hit (a skin's own; none: the player's)
SOUND_SUFFIXES = (".wav", ".ogg", ".mp3")
MAX_IMAGE_BYTES = 8 * 1024 * 1024
MAX_SKIN_BYTES = 512 * 1024 * 1024  # an .osk (sounds and all)
DEFAULT_COMBO = [[255, 192, 0], [0, 202, 0], [18, 124, 255], [242, 24, 57]]  # osu!'s, for a skin without its own


@dataclass(frozen=True, slots=True)
class Found:
    """A skin on this computer that can be imported: ``ref`` names it in requests."""

    ref: str  # "stable:<folder name>" | "lazer:<file name>"
    name: str
    source: str  # stable | lazer
    in_use: bool  # the skin osu!stable is set to


def skins_dir(cache_dir: Path) -> Path:
    d = Path(cache_dir) / "skins"
    d.mkdir(parents=True, exist_ok=True)
    return d


# ------------------------------------------------------------------ on this computer
def _stable_skin_in_use(root: Path) -> str | None:
    """``Skin = …`` of the install's ``osu!.<user>.cfg``."""
    for cfg in sorted(root.glob("osu!.*.cfg")):
        try:
            text = cfg.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        m = re.search(r"^\s*Skin\s*=\s*(.+?)\s*$", text, re.MULTILINE)
        if m:
            return m.group(1)
    return None


def _stable_folders(installs: list[Install]) -> dict[str, tuple[Path, bool]]:
    out: dict[str, tuple[Path, bool]] = {}
    for inst in installs:
        if inst.kind != "stable":
            continue
        folder = inst.root / "Skins"
        in_use = _stable_skin_in_use(inst.root)
        try:
            dirs = sorted(p for p in folder.iterdir() if p.is_dir())
        except OSError:
            continue
        for d in dirs:
            out.setdefault(d.name, (d, d.name == in_use))
    return out


def _lazer_exports(installs: list[Install]) -> dict[str, Path]:
    out: dict[str, Path] = {}
    for inst in installs:
        if inst.kind != "lazer":
            continue
        try:
            files = sorted(p for p in (inst.root / "exports").iterdir() if p.suffix.lower() == ".osk" and p.is_file())
        except OSError:
            continue
        for f in files:
            out.setdefault(f.name, f)
    return out


def found(installs: list[Install]) -> list[Found]:
    """The skins of the osu!stable installs and the skins exported in osu!lazer."""
    out = [Found(f"stable:{n}", n, "stable", used) for n, (_, used) in _stable_folders(installs).items()]
    out += [Found(f"lazer:{n}", Path(n).stem, "lazer", False) for n in _lazer_exports(installs)]
    return out


# ------------------------------------------------------------------ skin.ini
def _bool(v: str | None, default: bool) -> bool:
    if v is None:
        return default
    return v.strip() not in ("0", "false", "False", "")


def _colour(v: str | None) -> list[int] | None:
    if not v:
        return None
    parts = [p.strip() for p in v.split(",")]
    try:
        rgb = [max(0, min(255, int(float(p)))) for p in parts[:3]]
    except ValueError:
        return None
    return rgb if len(rgb) == 3 else None


def parse_ini(text: str) -> dict:
    """What the player uses of a ``skin.ini``, with osu!'s defaults for what it doesn't say."""
    values: dict[tuple[str, str], str] = {}
    section = ""
    for raw in text.lstrip("\ufeff").splitlines():
        line = raw.split("//", 1)[0].strip()
        if not line:
            continue
        if line.startswith("[") and line.endswith("]"):
            section = line[1:-1].strip().lower()
            continue
        if ":" in line:
            k, v = line.split(":", 1)
            values.setdefault((section, k.strip().lower()), v.strip())
    g = lambda k: values.get(("general", k))  # noqa: E731
    c = lambda k: values.get(("colours", k))  # noqa: E731
    combos = [col for i in range(1, 9) if (col := _colour(c(f"combo{i}"))) is not None]
    try:
        overlap = int(values.get(("fonts", "hitcircleoverlap"), "-2"))
    except ValueError:
        overlap = -2
    above = g("hitcircleoverlayabovenumber") or g("hitcircleoverlayabovenumer")  # osu! reads its old typo too
    return {
        "name": (g("name") or "").strip()[:80],
        "combo_colours": combos or DEFAULT_COMBO,
        "slider_border": _colour(c("sliderborder")) or [255, 255, 255],
        "slider_track": _colour(c("slidertrackoverride")),
        "slider_ball": _colour(c("sliderball")),
        "allow_slider_ball_tint": _bool(g("allowsliderballtint"), False),
        "cursor_expand": _bool(g("cursorexpand"), True),
        "cursor_rotate": _bool(g("cursorrotate"), True),
        "cursor_centre": _bool(g("cursorcentre"), True),
        "overlay_above_number": _bool(above, True),
        "hit_circle_prefix": (values.get(("fonts", "hitcircleprefix")) or "default").replace("\\", "/").strip(),
        "hit_circle_overlap": overlap,
    }


# ------------------------------------------------------------------ importing
def _wanted(rel: str, prefix: str) -> tuple[str, int] | None:
    """The element a file of the skin is (its fixed name, and 2 for an ``@2x`` image), or None to leave it out."""
    rel = rel.replace("\\", "/").lower()
    stem, dot, suffix = rel.rpartition(".")
    if dot and f".{suffix}" in SOUND_SUFFIXES and stem in SAMPLES:
        return stem, 1
    if not dot or f".{suffix}" not in IMAGE_SUFFIXES:
        return None
    scale = 2 if stem.endswith("@2x") else 1
    stem = stem.removesuffix("@2x")
    m = re.fullmatch(re.escape(prefix.lower()) + r"-(\d)", stem)
    if m:
        return f"default-{m.group(1)}", scale
    if "/" in stem:
        return None
    for el in ELEMENTS:
        frames = (f"{el}-0", f"{el}0") if el in ANIMATED else ()
        if stem == el or stem in frames:
            return el, scale
    return None


def _store(cache_dir: Path, name: str, source: str, key: str, files: dict[str, bytes]) -> str:
    """Write the skin read from ``files`` (its paths in it, lower or any case → bytes) and return its id."""
    ini_name = next((k for k in files if k.replace("\\", "/").lower() == "skin.ini"), None)
    ini = parse_ini(files[ini_name].decode("utf-8", errors="replace")) if ini_name else parse_ini("")
    picked: dict[str, tuple[str, int, bytes]] = {}  # element → (suffix, scale, bytes): the @2x image when there is one
    for rel, data in sorted(files.items()):
        hit = _wanted(rel, ini["hit_circle_prefix"])
        if hit is None or len(data) > MAX_IMAGE_BYTES:
            continue
        el, scale = hit
        if el not in picked or scale > picked[el][1]:
            picked[el] = (Path(rel).suffix.lower(), scale, data)
    if "hitcircle" not in picked:
        raise Invalid(
            "This skin has no hit circle (hitcircle.png): osu!lazer's built-in skins can't be drawn.", "skin_empty"
        )
    sid = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:40] or "skin"
    sid = f"{sid}-{hashlib.sha1(f'{source}:{key}'.encode()).hexdigest()[:8]}"
    folder = skins_dir(cache_dir) / sid
    folder.mkdir(parents=True, exist_ok=True)
    for old in folder.iterdir():
        old.unlink()
    elements = {}
    for el, (suffix, scale, data) in picked.items():
        (folder / f"{el}{suffix}").write_bytes(data)
        elements[el] = {"file": f"{el}{suffix}", "scale": scale}
    meta = {"id": sid, "name": ini["name"] or name, "source": source, "key": key, "ini": ini, "elements": elements}
    (folder / "meta.json").write_text(json.dumps(meta), encoding="utf-8")
    return sid


def _kept(rel: str) -> bool:
    """A file of a skin worth reading: an image, or a sound the player plays."""
    p = Path(rel.replace("\\", "/"))
    return p.suffix.lower() in IMAGE_SUFFIXES or (p.suffix.lower() in SOUND_SUFFIXES and p.stem.lower() in SAMPLES)


def _folder_files(folder: Path) -> dict[str, bytes]:
    out = {}
    for p in folder.rglob("*"):
        if not p.is_file():
            continue
        rel = p.relative_to(folder).as_posix()
        if rel.lower() == "skin.ini" or (_kept(rel) and p.stat().st_size <= MAX_IMAGE_BYTES):
            out[rel] = p.read_bytes()
    return out


def _osk_files(data: bytes) -> dict[str, bytes]:
    if len(data) > MAX_SKIN_BYTES:
        raise Invalid("The skin file is too large.", "skin_too_large")
    try:
        z = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile as exc:
        raise Invalid("Not an osu! skin (.osk).", "not_a_skin") from exc
    out = {}
    for info in z.infolist():
        rel = info.filename
        if info.is_dir() or info.file_size > MAX_IMAGE_BYTES:
            continue
        if rel.replace("\\", "/").lower().rsplit("/", 1)[-1] == "skin.ini" or _kept(rel):
            out[rel] = z.read(info)
    # an .osk made from a folder has its files under that folder: read them from there
    tops = {r.replace("\\", "/").split("/", 1)[0] for r in out}
    if len(tops) == 1 and all("/" in r.replace("\\", "/") for r in out):
        out = {r.replace("\\", "/").split("/", 1)[1]: v for r, v in out.items()}
    return out


def import_found(cache_dir: Path, installs: list[Install], ref: str) -> str:
    """Import the skin ``ref`` (as :func:`found` names it) and return its id."""
    source, _, key = ref.partition(":")
    if source == "stable":
        hit = _stable_folders(installs).get(key)
        if hit is None:
            raise Invalid("That skin isn't in osu!stable's Skins folder.", "skin_not_found")
        return _store(cache_dir, key, "stable", key, _folder_files(hit[0]))
    if source == "lazer":
        path = _lazer_exports(installs).get(key)
        if path is None:
            raise Invalid("That skin isn't in osu!lazer's exports folder.", "skin_not_found")
        return _store(cache_dir, Path(key).stem, "lazer", key, _osk_files(path.read_bytes()))
    raise Invalid("Unknown skin.", "skin_not_found")


def import_osk(cache_dir: Path, file_name: str, data: bytes) -> str:
    """Import an ``.osk`` the player added and return its id."""
    name = Path(file_name.replace("\\", "/")).stem or "skin"
    return _store(cache_dir, name, "file", hashlib.sha1(data).hexdigest(), _osk_files(data))


# ------------------------------------------------------------------ imported skins
def imported(cache_dir: Path) -> list[dict]:
    out = []
    for d in sorted(skins_dir(cache_dir).iterdir()):
        try:
            out.append(json.loads((d / "meta.json").read_text(encoding="utf-8")))
        except (OSError, ValueError):
            continue
    return out


def skin(cache_dir: Path, sid: str) -> dict | None:
    return next((m for m in imported(cache_dir) if m.get("id") == sid), None)


def skin_file(cache_dir: Path, sid: str, name: str) -> Path | None:
    """The image ``name`` of the skin ``sid``, taken from the folders' own listings (never built from the request)."""
    folder = next((d for d in skins_dir(cache_dir).iterdir() if d.is_dir() and d.name == sid), None)
    if folder is None or name == "meta.json":
        return None
    return next((p for p in folder.iterdir() if p.name == name and p.is_file()), None)


def chosen(cache_dir: Path) -> str | None:
    try:
        sid = json.loads((skins_dir(cache_dir) / "chosen.json").read_text(encoding="utf-8")).get("id")
    except (OSError, ValueError):
        return None
    return sid if isinstance(sid, str) and skin(cache_dir, sid) else None


def choose(cache_dir: Path, sid: str | None) -> None:
    (skins_dir(cache_dir) / "chosen.json").write_text(json.dumps({"id": sid}), encoding="utf-8")
