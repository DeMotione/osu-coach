"""Detailed Map Analysis: one play on its own (misses with map times, clusters to practise, timing, other plays
of the map)."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import TYPE_CHECKING

import pandas as pd

from osu_coach.common import frames
from osu_coach.common.clicks import clicks
from osu_coach.common.convert import flag, integer, iso, num, text
from osu_coach.common.errors import ApiError, Invalid
from osu_coach.domain.analysis.events import timestamp
from osu_coach.domain.analysis.models import UnsupportedReplay
from osu_coach.domain.analysis.playback import playback as replay_playback
from osu_coach.domain.player import build_profile
from osu_coach.domain.replays.eligibility import EXCLUDE_MODS, analysable, client_of, skip_reason
from osu_coach.domain.replays.models import mods_label, rate_from_mods
from osu_coach.features.check import report as check
from osu_coach.features.check.schemas import (
    CheckEvent,
    CheckList,
    CheckReplay,
    CheckReport,
    CheckSummary,
    MapPlay,
    MapPlays,
    MusicResult,
    Playback,
    PlaybackFrames,
    PlaybackMistake,
    PlaybackNote,
    PlayTiming,
    PracticeSection,
    SectionReason,
    TimingMark,
)
from osu_coach.infra import progress
from osu_coach.infra.beatmaps import music
from osu_coach.infra.beatmaps.parser import (
    audio_name,
    background_name,
    beatmapset_id,
    parse_beatmap_bytes,
    read_metadata,
)
from osu_coach.infra.library import Library
from osu_coach.infra.replays import locate
from osu_coach.infra.replays.osr import parse_replay
from osu_coach.infra.uploads import known_replay, same_file

if TYPE_CHECKING:
    from osu_coach.app.workspace import Workspace

CHECK_LIST = 300  # replays listed
MAP_PLAYS_MAX = 50  # other replays of the map read for the comparison
SECTIONS_SHOWN = 5
LABEL = "Detailed map analysis"


def _hold(ws: Workspace):
    """The busy gate: waits for another check (requests overlap), refuses at once while a job runs."""
    return ws.gate.hold(LABEL, wait=60 if ws.gate.holder in (None, LABEL) else 0)


@lru_cache(maxsize=5000)
def _map_title(path: str | None, _mtime: float) -> str:
    return check.map_label(read_metadata(path)) if path else check.NO_MAP


def map_title(path: str | None) -> str:
    if not path:
        return check.NO_MAP
    try:
        mtime = Path(path).stat().st_mtime
    except OSError:
        return check.NO_MAP
    return _map_title(path, mtime)


def _reason(ref: dict) -> str | None:
    if analysable(ref):
        return None
    return skip_reason(ref) or (
        "relax / autopilot / autoplay replays aren't checked"
        if ref.get("mods", 0) & EXCLUDE_MODS
        else "only osu!standard is supported"
    )


def _replay(ref: dict, lib: Library) -> CheckReplay:
    mods = "".join(ref.get("lazer_mods") or []) or ref.get("mod_string") or "NM"
    rate = num(ref.get("rate"))  # headers read before the speed was kept: a mod's own speed
    return CheckReplay(
        path=str(ref["path"]),
        played_at=iso(ref.get("timestamp")),
        player=ref.get("player") or "",
        map=map_title(lib.maps.get(ref.get("beatmap_md5"))),
        mods=mods,
        rate=rate if rate is not None and rate > 0 else rate_from_mods(int(ref.get("mods") or 0)),
        accuracy=num(ref.get("accuracy")),
        beatmap_md5=ref.get("beatmap_md5"),
        analysable=analysable(ref),
        reason=_reason(ref),
    )


def _search(refs: list[dict], q: str, lib: Library) -> list[dict]:
    """The replays whose map title holds every word of ``q`` (any case). Only maps already found are searched: a
    search doesn't read the rest of the installs."""
    words = q.lower().split()
    titles: dict[str | None, str] = {}
    out = []
    for r in refs:
        md5 = r.get("beatmap_md5")
        if md5 not in titles:
            osu = lib.maps.get(md5)
            titles[md5] = map_title(osu).lower() if osu else ""
        if all(w in titles[md5] for w in words):
            out.append(r)
    return out


def replay_list(ws: Workspace, path: str | None, only_map: bool, q: str | None = None) -> CheckList:
    """Replays to pick from, newest first; ``path`` (a replay opened elsewhere or uploaded) is always in the list,
    ``only_map``: only (all of) the plays of that replay's map; ``q``: only the replays whose map title holds its
    words, out of all of them (not only the newest)."""
    with _hold(ws):
        lib = ws.replay_library()  # first: before any scan, the installs' newest replays are known only from it
        p = known_replay(path, ws.cache_dir, ws.libraries()) if path else None
        if p:
            lib = ws.open_replay(p)[0]
        if lib is None:
            return CheckList(available=False, replays=[], selected=None, focus_md5=None, only_map=False)
        every = lib.eligible("*")
        refs = (_search(every, q, lib) if q and q.split() else every)[:CHECK_LIST]
        if p and not any(same_file(r["path"], p) for r in refs):
            h = next((r for r in lib.replays if same_file(r["path"], p)), None) or locate.replay_header(p)
            if h:
                refs = [h] + refs
        if not refs:
            return CheckList(available=True, replays=[], selected=None, focus_md5=None, only_map=False)
        chosen = next((r for r in refs if p and same_file(r["path"], p)), refs[0])
        focus = chosen.get("beatmap_md5")
        if only_map and focus:
            mine = [r for r in every if r.get("beatmap_md5") == focus]
            refs = [r for r in refs if r.get("beatmap_md5") == focus]
            refs += [r for r in mine if not any(same_file(r["path"], x["path"]) for x in refs)]
            refs.sort(key=lambda r: str(r.get("timestamp") or ""), reverse=True)
        if lib.has_unread_maps():
            lib.missing_maps(refs)  # the map titles of the list
        return CheckList(
            available=True,
            replays=[_replay(r, lib) for r in refs],
            selected=str(chosen["path"]),
            focus_md5=focus,
            only_map=bool(only_map and focus),
        )


# ------------------------------------------------------------------ the report
def report(ws: Workspace, path: str, online: bool | None) -> CheckReport:
    """``online``: download the map if it's missing (None: the ``download_maps`` setting)."""
    p = known_replay(path, ws.cache_dir, ws.libraries())
    with _hold(ws):
        lib, ref = ws.open_replay(p)
        if ref is None:
            raise Invalid("Not an osu! replay.", "not_a_replay")
        reason = _reason(ref)
        if reason:
            raise ApiError(422, "not_checkable", f"This replay can't be checked: {reason}.")
        missing = lib.missing_maps([ref])
        if missing and ws.settings().online(online):
            lib.fetch_missing(missing)
        analyses, errors = lib.analyze([ref], workers=1)
        if not analyses:
            raise ApiError(
                422, "check_failed", f"Can't check this replay: {errors[0][1] if errors else 'unknown error'}"
            )
        a = analyses[0]
        # the player's other plays of the map, on the same osu! version (#189)
        same = [
            r
            for r in lib.replays
            if r.get("beatmap_md5") == ref.get("beatmap_md5")
            and analysable(r)
            and (r.get("player") or "") == (ref.get("player") or "")
            and client_of(r) == client_of(ref)
            and not same_file(r["path"], ref["path"])
        ]
        others = lib.analyze(same[:MAP_PLAYS_MAX], workers=ws.config.analysis_workers)[0] if same else []
        conn = progress.connect(lib.cache)
        try:
            cmp = check.compare(progress.saved_plays(conn, a), a, others)
            progress.record(conn, [a] + list(others))
        finally:
            conn.close()
    return _report(a, cmp, str(p))


def _report(a, cmp: dict, path: str) -> CheckReport:
    ev = check.events(a)
    s = check.summary(a, ev)
    m = a.meta
    rate = num(s["rate"]) or 1.0
    verdict = list(s["verdict"])
    if not s["completed"] and not any(v.startswith("Failed") for v in verdict):
        verdict.append("Failed play.")
    summary = CheckSummary(
        player=s["player"] or "",
        played_at=iso(s["date"]),
        map=text(s["map"]) or check.NO_MAP,
        mods_label=mods_label(s["mods"], rate),
        client=text(s["client"]),
        creator=m.creator,
        beatmap_id=integer(m.beatmap_id) or None,
        accuracy=num(s["accuracy"]),
        combo=integer(s["combo"]),
        map_combo=integer(s["map_combo"]),
        misses=int(s["misses"]),
        slider_breaks=int(s["slider_breaks"]),
        stars=num(s["stars"]),
        bpm=num(s["bpm"]),
        ur=num(s["ur"]),
        rate=rate,
        ar=num(m.ar),
        od=num(m.od),
        cs=num(m.cs),
        hp=num(m.hp),
        length_s=num(s.get("length_s")),
        completed=bool(s["completed"]),
        sim_exact=bool(s["sim_exact"]),
        sim_agreement=num(s["sim_agreement"]),
        verdict=verdict,
    )
    events = [
        CheckEvent(
            time=float(r["time"]),
            timestamp=r["timestamp"],
            what=r["what"],
            reason=r["reason"],
            reason_label=check.REASON_WORDS.get(r["reason"], r["reason"]),
            detail=r["detail"] or "",
            pattern=check.pattern_label(r["pattern"], r["stream_bpm"]),
        )
        for r in ev.to_dict("records")
    ]
    sections = []
    for x in check.practice_sections(a, ev)[:SECTIONS_SHOWN]:
        reasons = [
            SectionReason(reason=k, label=check.REASON_WORDS.get(k, k), count=int(n))
            for k, n in sorted(x["reasons"].items(), key=lambda kv: -kv[1])
        ]
        sections.append(
            PracticeSection(
                start=check.timestamp(x["start"]),
                end=check.timestamp(x["end"]),
                seconds=float(x["seconds"]),
                notes=int(x["notes"]),
                count=int(x["count"]),
                reasons=reasons,
                pattern=check.pattern_label(x["pattern"], x["bpm"]) if x["pattern"] else "",
                first_event=check.timestamp(x["first_event"]),
                last_event=check.timestamp(x["last_event"]),
            )
        )
    t = check.play_timing(a)
    timing = None
    if t is not None:
        marks = [
            TimingMark(
                time=float(r["time"]),
                what=r["what"],
                label=f"{r['timestamp']} {r['what']}: {check.REASON_WORDS.get(r['reason'], r['reason'])}",
            )
            for r in ev.to_dict("records")
        ]
        timing = PlayTiming(
            time=t["time"],
            error=t["error"],
            result=t["result"],
            trend=[num(v) for v in t["trend"]],
            window_300=num(t["window_300"]),
            top=float(t["top"]),
            length_ms=float(t["length_ms"]),
            marks=marks,
        )
    prof = _single_profile(a)
    return CheckReport(
        path=path,
        summary=summary,
        events=events,
        sections=sections,
        timing=timing,
        map_plays=_map_plays(cmp),
        clicks_screen=clicks(frames.objects(prof), "screen") if prof else None,
        clicks_movement=clicks(frames.objects(prof), "movement") if prof else None,
    )


# ------------------------------------------------------------------ the replay player (#199)
SLIDER_WORDS = {
    "head": "Combo break: slider head missed",
    "follow": "Slider break: left the slider",
    "released": "Slider break: released the key",
    "key_swap": "Slider break: swapped keys",
}


def _mistake_label(kind: str, reason: str) -> str:
    if kind == "miss":
        return "Spinner not finished" if reason == "spinner" else f"Miss: {check.REASON_WORDS.get(reason, reason)}"
    if kind == "slider_break":
        return SLIDER_WORDS.get(reason, "Slider break")
    return "Slider end missed"


_IMAGES = (".jpg", ".jpeg", ".png")
_SOUNDS = (".mp3", ".ogg", ".wav")


def _beside(osu: Path, name: str | None, suffixes: tuple[str, ...]) -> Path | None:
    """The file ``name`` of the map's folder (an osu!stable Songs folder), or None: lazer's store and the maps
    downloaded here have nothing beside them. Only a file of that folder, and only of the kind asked."""
    if not name or Path(name).suffix.lower() not in suffixes:
        return None
    folder = osu.parent.resolve()
    found = (folder / name).resolve()
    return found if found.parent == folder and found.is_file() else None


def background_file(osu: Path, osu_bytes: bytes) -> Path | None:
    """The map's background image beside its .osu file, or None."""
    return _beside(osu, background_name(osu_bytes.decode("utf-8", "replace")), _IMAGES)


def audio_file(osu: Path, osu_bytes: bytes) -> Path | None:
    """The map's music beside its .osu file, or None."""
    return _beside(osu, audio_name(osu_bytes.decode("utf-8", "replace")), _SOUNDS)


def music_file(cache_dir: Path, osu: Path, osu_bytes: bytes) -> Path | None:
    """The map's music: beside its .osu file (osu!stable), else downloaded here before (:mod:`music`), or None."""
    text = osu_bytes.decode("utf-8", "replace")
    return _beside(osu, audio_name(text), _SOUNDS) or music.kept(cache_dir, beatmapset_id(text), audio_name(text))


def _known_map(lib: Library, replay: Path) -> str | None:
    """The .osu file of the map of ``replay`` as ``lib`` knows it (None: it doesn't know the replay or its map)."""
    ref = next((r for r in list(lib.replays) if same_file(r["path"], replay)), None)
    return lib.maps.get(ref.get("beatmap_md5")) if ref else None


def _map_osu(ws: Workspace, path: str) -> tuple[Path, bytes] | None:
    """The .osu file of the map of the replay ``path`` and its bytes, or None (never downloads)."""
    p = known_replay(path, ws.cache_dir, ws.libraries())
    # a replay already read only needs looking up: it must not wait for a scan, an analysis or the map's report, nor be
    # refused by them (the browser asks for the music whenever it loads or moves, and doesn't ask again)
    osu = next((o for lib in ws.libraries() for o in [_known_map(lib, p)] if o), None)
    if osu is None:
        with _hold(ws):
            lib, ref = ws.open_replay(p)
            osu = lib.maps.get(ref.get("beatmap_md5")) if ref else None
    try:
        return (Path(osu), Path(osu).read_bytes()) if osu else None
    except OSError:
        return None


def _map_file(ws: Workspace, path: str, find, missing: ApiError) -> Path:
    """What ``find(osu, osu_bytes)`` finds for the map of the replay ``path`` (never downloads)."""
    m = _map_osu(ws, path)
    found = find(*m) if m else None
    if found is None:
        raise missing
    return found


def background(ws: Workspace, path: str) -> Path:
    """The background image of the map of the replay ``path``."""
    return _map_file(
        ws, path, background_file, ApiError(404, "no_background", "The map's background isn't on this computer.")
    )


_NO_AUDIO = "The map's music isn't on this computer."


def audio(ws: Workspace, path: str) -> Path:
    """The music of the map of the replay ``path``: from its folder, or downloaded before."""
    return _map_file(ws, path, lambda osu, b: music_file(ws.cache_dir, osu, b), ApiError(404, "no_audio", _NO_AUDIO))


def music_to_download(ws: Workspace, path: str, online: bool | None) -> tuple[int, str]:
    """The beatmap set and song file to download for the replay ``path`` (refused before a job starts): 409
    ``offline`` when downloads are off, 404 ``no_audio`` when the map names no song or its set isn't known."""
    if not ws.settings().online(online):
        raise ApiError(409, "offline", "Downloading maps is turned off in Settings.")
    m = _map_osu(ws, path)
    text = m[1].decode("utf-8", "replace") if m else ""
    set_id, name = beatmapset_id(text), audio_name(text)
    if not set_id or not name:
        raise ApiError(404, "no_audio", "The map's music can't be found online: its beatmap set isn't known.")
    return set_id, name


def download_music(ws: Workspace, set_id: int, name: str, report) -> MusicResult:
    """The job: the beatmap set downloaded from a mirror, its song kept (see :mod:`music`)."""
    report.note("Downloading the map's music")
    return MusicResult(found=music.fetch(ws.cache_dir, set_id, name) is not None)


def playback(ws: Workspace, path: str, online: bool | None) -> Playback:
    """The replay to watch: the map as it was played, the cursor, and its misses, slider breaks and missed slider
    ends with their times. ``online``: download the map if it's missing (None: the ``download_maps`` setting)."""
    p = known_replay(path, ws.cache_dir, ws.libraries())
    with _hold(ws):
        lib, ref = ws.open_replay(p)
        if ref is None:
            raise Invalid("Not an osu! replay.", "not_a_replay")
        reason = _reason(ref)
        if reason:
            raise ApiError(422, "not_checkable", f"This replay can't be watched: {reason}.")
        missing = lib.missing_maps([ref])
        if missing and ws.settings().online(online):
            lib.fetch_missing(missing)
        osu = lib.maps.get(ref.get("beatmap_md5"))
        if not osu:
            raise ApiError(422, "map_missing", "The replay's map isn't on this computer.")
        try:
            raw, osu_bytes = Path(ref["path"]).read_bytes(), Path(osu).read_bytes()
        except OSError as exc:
            raise ApiError(404, "replay_not_found", "The replay file is no longer on this computer.") from exc
    try:
        bm = parse_beatmap_bytes(osu_bytes)
        pb = replay_playback(parse_replay(raw, source_path=str(ref["path"])), bm)
    except UnsupportedReplay as exc:
        raise ApiError(422, "not_checkable", f"This replay can't be watched: {exc}.") from exc
    heard = music_file(ws.cache_dir, Path(osu), osu_bytes) is not None
    return Playback(
        set_id=bm.beatmapset_id,
        background=background_file(Path(osu), osu_bytes) is not None,
        audio=heard,
        audio_download=not heard and bm.beatmapset_id > 0 and ws.settings().online(online),
        radius=pb.radius,
        preempt=pb.preempt,
        fade_in=pb.fade_in,
        hidden=pb.hidden,
        rate=pb.rate,
        hit300=pb.hit300,
        hit100=pb.hit100,
        hit50=pb.hit50,
        start=pb.start,
        end=pb.end,
        frames=PlaybackFrames(
            t=pb.t.round(1).tolist(),
            x=pb.x.round(1).tolist(),
            y=pb.y.round(1).tolist(),
            keys=pb.keys.tolist(),
        ),
        notes=[
            PlaybackNote(
                kind=n.kind,
                time=n.time,
                end_time=n.end_time,
                x=n.x,
                y=n.y,
                combo=n.combo,
                colour=n.colour,
                spans=n.spans,
                path=list(n.path),
                result=n.result,
                head_hit=n.head_hit,
                end_hit=n.end_hit,
                error=n.error,
            )
            for n in pb.notes
        ],
        mistakes=[
            PlaybackMistake(
                time=m.time,
                kind=m.kind,
                x=round(m.x, 1),
                y=round(m.y, 1),
                reason=m.reason,
                label=_mistake_label(m.kind, m.reason),
                timestamp=timestamp(m.time),
            )
            for m in pb.mistakes
        ],
    )


def _single_profile(a):
    try:
        return build_profile([a], with_ratings=False)
    except Exception:  # noqa: BLE001 - a very short play may be too little for a profile
        return None


def _map_plays(cmp: dict) -> MapPlays:
    plays: pd.DataFrame = cmp["plays"]  # every column of report.PLAY_COLUMNS
    rows = []
    for r in plays.to_dict("records"):
        path = r["path"] if isinstance(r["path"], str) else ""
        date = r["date"]
        rows.append(
            MapPlay(
                this=bool(r["this"]),
                same_settings=bool(r["same_settings"]),
                played_at=iso(date) if date is not None and not pd.isna(date) else None,
                mods_label=mods_label(r["mods"], r["rate"]),
                settings_label=check.settings_label(r) or "–",
                bpm=num(r["bpm"]),
                stars=num(r["stars"]),
                accuracy=num(r["accuracy"]),
                misses=integer(r["nmiss"]),
                combo=integer(r["max_combo"]),
                ur=num(r["ur"]),
                passed=flag(r["completed"]),
                path=path,
                path_exists=bool(path) and Path(path).exists(),
            )
        )
    # the map_best* and ur_median keys are only there when other plays have the same settings
    best = cmp.get("map_best")
    return MapPlays(
        first=len(plays) <= 1,
        settings=cmp["settings"] or "normal speed",
        same_settings_plays=int(cmp["map_plays"]),
        best_misses=integer(cmp.get("map_best_misses")),
        best_accuracy=num(cmp.get("map_best_accuracy")),
        is_best=None if best is None else bool(best),
        ur_median=num(cmp.get("ur_median")),
        other_settings=int(cmp["other_settings"]),
        rows=rows,
    )
