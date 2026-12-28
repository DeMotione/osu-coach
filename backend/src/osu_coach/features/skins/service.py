"""The replay player's skins (#199): listing, importing and choosing them."""

from __future__ import annotations

from typing import TYPE_CHECKING

from osu_coach.common.errors import Invalid
from osu_coach.features.skins.schemas import Skin, SkinElement, SkinEntry, SkinIni, SkinList
from osu_coach.infra import skins

if TYPE_CHECKING:
    from osu_coach.app.workspace import Workspace

MAX_OSK_BYTES = skins.MAX_SKIN_BYTES


def _ref(meta: dict) -> str:
    return f"skin:{meta['id']}"


def listing(ws: Workspace) -> SkinList:
    """The skins imported, then the ones on this computer not imported yet."""
    have = skins.imported(ws.cache_dir)
    taken = {(m.get("source"), m.get("key")) for m in have}
    found = skins.found(ws.installs())
    in_use = {f.name for f in found if f.in_use}
    out = [
        SkinEntry(
            ref=_ref(m),
            name=m.get("name") or m["id"],
            source=m.get("source", "file"),
            imported=True,
            in_use=m.get("source") == "stable" and m.get("key") in in_use,
        )
        for m in have
    ]
    for f in found:
        key = f.ref.partition(":")[2]
        if (f.source, key) not in taken:
            out.append(SkinEntry(ref=f.ref, name=f.name, source=f.source, imported=False, in_use=f.in_use))
    chosen = skins.chosen(ws.cache_dir)
    return SkinList(chosen=f"skin:{chosen}" if chosen else None, skins=out)


def choose(ws: Workspace, ref: str | None) -> SkinList:
    """Draw with the skin ``ref`` (imported first when it isn't yet), or with osu! coach's own look (None)."""
    if ref is None:
        skins.choose(ws.cache_dir, None)
        return listing(ws)
    if ref.startswith("skin:"):
        sid = ref.removeprefix("skin:")
        if skins.skin(ws.cache_dir, sid) is None:
            raise Invalid("Unknown skin.", "skin_not_found")
    else:
        sid = skins.import_found(ws.cache_dir, ws.installs(), ref)
    skins.choose(ws.cache_dir, sid)
    return listing(ws)


def upload(ws: Workspace, file_name: str, data: bytes) -> SkinList:
    """Import an .osk the player added, and draw with it."""
    if len(data) > MAX_OSK_BYTES:
        raise Invalid("The skin file is too large.", "skin_too_large")
    skins.choose(ws.cache_dir, skins.import_osk(ws.cache_dir, file_name, data))
    return listing(ws)


def chosen(ws: Workspace) -> Skin | None:
    """The skin the player draws with; None: osu! coach's own look."""
    sid = skins.chosen(ws.cache_dir)
    meta = skins.skin(ws.cache_dir, sid) if sid else None
    if meta is None:
        return None
    ini = meta["ini"]
    return Skin(
        ref=_ref(meta),
        name=meta.get("name") or sid,
        ini=SkinIni(**{k: ini[k] for k in SkinIni.model_fields}),
        elements={
            el: SkinElement(url=f"/api/skins/{meta['id']}/files/{e['file']}", scale=int(e.get("scale", 1)))
            for el, e in meta["elements"].items()
        },
    )
