from __future__ import annotations

from fastapi import APIRouter

from osu_coach.app.deps import WorkspaceDep
from osu_coach.common.errors import responses
from osu_coach.features.devices import service as svc
from osu_coach.features.devices.schemas import DeviceCheck, KeepGear

router = APIRouter(tags=["Settings"])


@router.get("/devices", summary="Your setup next to the devices themselves")
def get_devices(ws: WorkspaceDep) -> DeviceCheck:
    """Reads the SayoDevice plugged in, and the tablet area (OpenTabletDriver's or osu!lazer's) or osu!'s mouse
    sensitivity, whichever the player aims with. Nothing on a device or in a driver is changed."""
    return svc.check(ws)


@router.post("/devices/keep", summary="Keep the setup as it is next to these devices", responses=responses(422))
def keep_gear(keep: KeepGear, ws: WorkspaceDep) -> DeviceCheck:
    """Their differences aren't asked about again (``ask``) until the device has other values."""
    return svc.keep(ws, keep.parts)
