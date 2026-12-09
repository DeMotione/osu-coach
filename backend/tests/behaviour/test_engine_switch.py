"""Switching the rating engine (Settings → Skill measurement)."""

import pytest

from tests.conftest import wait

pytestmark = pytest.mark.usefixtures("_isolated")


def test_switching_the_engine_recalculates_the_skills_as_a_job_the_app_waits_for(analysed):
    # #157: the skills are recalculated in a job (the app is covered while it runs), and once it has finished every
    # page has the new engine's numbers
    response = analysed.post("/api/settings/rating-engine", json={"rating_engine": "irt"})
    assert response.status_code == 202
    job = response.json()
    assert job["kind"] == "ratings"
    done = wait(analysed, job)
    assert done["status"] == "succeeded" and done["result"] == {"engine": "irt"}
    assert analysed.get("/api/settings").json()["rating_engine"] == "irt"
    assert analysed.get("/api/profile/overview").json()["engine"] == "irt"
    # and back
    assert wait(analysed, analysed.post("/api/settings/rating-engine", json={"rating_engine": "comfort"}).json())[
        "result"
    ] == {"engine": "comfort"}
    assert analysed.get("/api/profile/overview").json()["engine"] == "comfort"


def test_an_unknown_engine_is_refused(client):
    response = client.post("/api/settings/rating-engine", json={"rating_engine": "elo"})
    assert response.status_code == 422 and response.json()["code"]
