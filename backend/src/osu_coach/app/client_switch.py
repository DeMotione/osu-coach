"""Switching the osu! version played (#189).

Once a version is chosen, every page shows the replays and plays of that version only. A switch brings the other
version's in: the last scan is read again with that version's installs, then analysed with the Replays page's saved
choices (plays analysed before come from the cache), also when the replays were only scanned before. It runs as the
``analysis`` job the Replays page runs, so the app is covered by the analysis screen meanwhile, as for any analysis
the player starts. Before anything was read (no scan, no analysis) the choice is only saved.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

from fastapi import APIRouter
from pydantic import BaseModel, Field

from osu_coach.app.autoanalyze import saved_request
from osu_coach.app.deps import WorkspaceDep
from osu_coach.common.errors import ApiError, Busy, responses
from osu_coach.common.jobs import job_view
from osu_coach.common.schemas import Request
from osu_coach.common.texts import CLIENT_NAMES
from osu_coach.features.library import session
from osu_coach.features.library.schemas import AnalysisJob, AnalysisResult
from osu_coach.features.library.service import rescan_args
from osu_coach.features.settings.schemas import AppSettings, Client
from osu_coach.features.settings.service import app_settings

if TYPE_CHECKING:
    from osu_coach.app.workspace import Workspace
    from osu_coach.infra.jobs import Reporter

router = APIRouter(tags=["Settings"])


class ClientChoice(Request):
    client: Client = Field(description="The osu! version played.")


class ClientSwitch(BaseModel):
    settings: AppSettings
    job: AnalysisJob | None = Field(
        description="Reading the version's replays again and analysing them; null: nothing to read again (nothing "
        "scanned or analysed yet, or the version was already chosen)."
    )


def _installs_back_on(ws: Workspace, client: str) -> dict:
    """The version's installs switched back on when every one of them is off: the setup guide used to switch off
    the installs of the version not chosen then, and a switch must read the version's replays."""
    mine = [str(i.root) for i in ws.installs() if i.kind == client]
    skipped = ws.settings().skipped_installs
    if mine and all(root in skipped for root in mine):
        return {"skipped_installs": [root for root in skipped if root not in mine]}
    return {}


def _read_again(ws: Workspace, report: Reporter) -> AnalysisResult:
    """The last scan again for the version chosen, then the analysis with the saved choices. Nothing of that version
    to analyse is not a failure: its pages say so, and the result's warnings why."""
    args = rescan_args(ws)
    notes = session.run_scan(ws, args, report).warnings if args is not None else []
    try:
        result = session.run_analysis(ws, saved_request(ws), report)
    except ApiError as exc:
        said = list(dict.fromkeys([*notes, exc.message]))  # "left out" is said by the scan and the selection alike
        return AnalysisResult(analysed=0, skipped=0, best_replays=None, profile_ready=False, warnings=said)
    return result.model_copy(update={"warnings": [*notes, *result.warnings]})


@router.post(
    "/settings/client",
    summary="Switch the osu! version played (background job: its replays read and analysed)",
    responses=responses(409, 422),
)
def switch_client(choice: ClientChoice, ws: WorkspaceDep) -> ClientSwitch:
    """Saves the choice: from then on every page shows the replays and plays of that version only. When replays were
    scanned or analysed, an ``analysis`` job reads them again for it and analyses them with the Replays page's saved
    choices. 409 ``busy`` while another scan or analysis runs: then nothing changes."""
    client = choice.client
    if ws.chosen_client() == client:
        return ClientSwitch(settings=app_settings(ws), job=None)
    changes = {"client": client, **_installs_back_on(ws, client)}
    before = {key: ws.settings().values.get(key) for key in changes}
    ws.update_settings(**changes)
    if ws.scan_args is None and not ws.analysed_any:  # nothing read yet: the Replays page reads this version's
        return ClientSwitch(settings=app_settings(ws), job=None)
    try:
        job = ws.jobs.start("analysis", f"Switching to {CLIENT_NAMES[client]}", lambda report: _read_again(ws, report))
    except Busy:
        ws.update_settings(**before)  # the pages keep showing what the scan or analysis running reads
        raise
    return ClientSwitch(settings=app_settings(ws), job=job_view(AnalysisJob, job))
