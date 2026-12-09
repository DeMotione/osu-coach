from __future__ import annotations

from fastapi import APIRouter

from osu_coach.app.deps import WorkspaceDep
from osu_coach.common.errors import responses
from osu_coach.common.jobs import job_view
from osu_coach.common.setup import SetupModel, setup_model
from osu_coach.features.settings.schemas import (
    AppSettings,
    RatingEngineChoice,
    RatingsJob,
    SettingsPatch,
    SetupUpdate,
)
from osu_coach.features.settings.service import NULLABLE, app_settings, recalculate, save_setup

router = APIRouter(tags=["Settings"])


@router.get("/settings", summary="Remembered choices")
def get_settings(ws: WorkspaceDep) -> AppSettings:
    return app_settings(ws)


@router.patch("/settings", summary="Change remembered choices", responses=responses(422))
def patch_settings(patch: SettingsPatch, ws: WorkspaceDep) -> AppSettings:
    changes = {
        k: v for k, v in patch.model_dump(exclude_unset=True, mode="json").items() if v is not None or k in NULLABLE
    }
    if changes:
        ws.update_settings(**changes)
    return app_settings(ws)


@router.post(
    "/settings/rating-engine",
    summary="Switch the rating engine (background job: the skills recalculated with it)",
    status_code=202,
    responses=responses(422),
)
def switch_rating_engine(choice: RatingEngineChoice, ws: WorkspaceDep) -> RatingsJob:
    """Saves the choice, then recalculates the skills with it; the job ends once every page has the new numbers.
    Not exclusive: it neither waits for nor holds up a scan or an analysis."""
    ws.update_settings(rating_engine=choice.rating_engine)
    job = ws.jobs.start("ratings", "Recalculating your skills", lambda report: recalculate(ws, report), exclusive=False)
    return job_view(RatingsJob, job)


@router.get("/setup", summary="Your setup (aim device, keys)")
def get_setup(ws: WorkspaceDep) -> SetupModel:
    return setup_model(ws.setup())


@router.put("/setup", summary="Save your setup", responses=responses(422))
def put_setup(setup: SetupUpdate, ws: WorkspaceDep) -> SetupModel:
    save_setup(ws, setup.model_dump())
    return setup_model(ws.setup())
