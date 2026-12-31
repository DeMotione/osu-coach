from __future__ import annotations

import datetime as dt
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from osu_coach.common.jobs import JobBase
from osu_coach.common.schemas import Request
from osu_coach.common.setup import SetupModel
from osu_coach.domain.replays.selection import DateRange, Latest, SourceMode

ReplaySet = Literal["all", "best"]
RatingEngine = Literal["comfort", "irt"]
Client = Literal["stable", "lazer"]


class AppSettings(BaseModel):
    """Choices remembered across starts (``settings.json`` in the data folder, shared with the command line)."""

    source_mode: SourceMode = "library"
    folders: str = Field("", description="Extra replay folders, one per line.")
    latest: Latest = Field(Latest.newest_500, description="Newest of the found replays to analyse.")
    date_range: DateRange = "all"
    date_from: dt.date | None = None
    date_to: dt.date | None = None
    replay_set: ReplaySet = "all"
    rating_engine: RatingEngine = Field(
        "comfort", description="The engine that makes the skill ratings; irt (Star-Scale IRT) is experimental."
    )
    level_override: float | None = Field(None, description="Level (★) set by hand; null = detected.")
    player: str | None = Field(None, description="Player analysed last; '*' = all players.")
    manual_comfort: float = Field(2.5, description="Star rating for playlists without analysed replays.")
    setup_saved: bool = False
    onboarded: bool = Field(False, description="The first-start setup guide was finished or skipped.")
    auto_analyse: bool = Field(
        True, description="Analyse new plays by themselves: the replays osu! saves while osu! coach runs."
    )
    skipped_installs: list[str] = Field(
        [], description="osu! installs found on this computer whose replays aren't read (folders)."
    )
    client: Client = Field(
        "stable",
        description="The osu! version the player plays (#189): its installs are scanned, the map exports open on it and "
        "the keys are named as it records them. Until chosen (client_chosen false): what the replays / installs say.",
    )
    client_chosen: bool = Field(
        False,
        description="The osu! version was chosen (here, in the guide or the setup): every page then shows the replays "
        "and plays of that version only (switch it with POST /api/settings/client). Until then, every replay.",
    )
    download_maps: bool = Field(
        True,
        description="Download the beatmaps that aren't on this computer (osu.direct lookup, osu.ppy.sh file): for "
        "analyses, Detailed Map Analysis and Play Goals.",
    )
    auto_devices: bool = Field(
        True,
        description="Compare the setup with the devices themselves at start-up (GET /api/devices) and ask when they "
        "differ.",
    )
    tournament_settings: bool = Field(False, description="Show Map Pool Practice in the Improve navigation.")


class SettingsPatch(Request):
    """Fields to change; fields left out stay as they are (``null`` clears a nullable one)."""

    source_mode: SourceMode | None = None
    folders: str | None = Field(None, max_length=20000)
    latest: Latest | None = None
    date_range: DateRange | None = None
    date_from: dt.date | None = None
    date_to: dt.date | None = None
    replay_set: ReplaySet | None = None
    rating_engine: RatingEngine | None = None
    level_override: float | None = Field(None, ge=1.0, le=12.0)
    player: str | None = Field(None, max_length=200)
    manual_comfort: float | None = Field(None, ge=1.0, le=8.0)
    onboarded: bool | None = None
    auto_analyse: bool | None = None
    skipped_installs: list[str] | None = Field(None, max_length=50)
    download_maps: bool | None = None
    auto_devices: bool | None = None
    tournament_settings: bool | None = None
    client: Client | None = None

    @model_validator(mode="after")
    def _dates_in_order(self):
        if self.date_from and self.date_to and self.date_from > self.date_to:
            raise ValueError("The start of the date range is after its end.")
        return self


class SetupUpdate(SetupModel, Request):
    pass


class RatingEngineChoice(Request):
    rating_engine: RatingEngine


class RatingsResult(BaseModel):
    engine: RatingEngine = Field(description="The engine the skills were recalculated with.")


class RatingsJob(JobBase):
    """The skills recalculated with the rating engine just chosen (#157)."""

    kind: Literal["ratings"]
    result: RatingsResult | None
