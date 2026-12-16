"""Saving, opening and removing map pools (map-pool-practice/SPEC.md, "Save Map Pool" and view 2)."""

import pytest
from tests.conftest import make_client

pytestmark = pytest.mark.usefixtures("_isolated")


def row(id_: int, slot: str | None, diff: int = 0) -> dict:
    difficulties = [
        {
            "md5": f"{id_}-{i}",
            "name": f"Diff {i}",
            "bpm": 180,
            "ar": 9,
            "length": 90,
            "stars": {"nm": 6 - i, "hr": 6.5 - i, "hd": 6.1 - i, "dt": 8 - i},
            "image": f"{'a' * 40}.jpg" if i == 0 else None,  # a saved pool keeps each difficulty's image too
        }
        for i in range(2)
    ]
    return {
        "id": id_,
        "map": {"artist": "Artist", "title": f"Map {id_}", "difficulties": difficulties},
        "diff": diff,
        "slot": slot,
    }


POOL = {"name": "Spring Cup – Qualifiers", "rows": [row(1, "NM 1"), row(2, None, diff=1)], "next_id": 3}


def save(client, pool=POOL):
    r = client.post("/api/map-pools", json=pool)
    assert r.status_code == 201, r.text
    return r.json()


def test_save_keeps_the_name_the_maps_and_each_maps_difficulty_and_slot(client):
    saved = save(client)
    assert client.get("/api/map-pools").json() == [{"id": saved["id"], "name": "Spring Cup – Qualifiers"}]
    opened = client.get(f"/api/map-pools/{saved['id']}").json()
    assert opened["rows"] == POOL["rows"]  # a map without a slot yet is saved too
    assert opened["next_id"] == 3


def test_a_saved_pool_is_there_after_a_restart(tmp_path, client):
    saved = save(client)
    restarted = make_client(tmp_path / "cache")  # the client fixture's data folder
    assert restarted.get("/api/map-pools").json() == [{"id": saved["id"], "name": POOL["name"]}]


def test_saving_an_opened_pool_again_changes_it_without_a_copy(client):
    saved = save(client)
    save(client, {**POOL, "name": "Other pool"})
    changed = {**POOL, "rows": [row(1, "HR 1"), row(2, "NM 1", diff=0)]}
    r = client.put(f"/api/map-pools/{saved['id']}", json=changed)
    assert r.status_code == 200, r.text
    names = [p["name"] for p in client.get("/api/map-pools").json()]
    assert names == ["Spring Cup – Qualifiers", "Other pool"]  # same place in the list, no copy
    assert client.get(f"/api/map-pools/{saved['id']}").json()["rows"] == changed["rows"]


def test_rename_changes_the_saved_pool_not_a_copy(client):
    saved = save(client)
    r = client.put(f"/api/map-pools/{saved['id']}", json={**POOL, "name": "  Spring Cup – Semifinals "})
    assert r.json()["name"] == "Spring Cup – Semifinals"
    assert client.get("/api/map-pools").json() == [{"id": saved["id"], "name": "Spring Cup – Semifinals"}]


def test_open_a_pool_that_isnt_saved(client):
    r = client.get("/api/map-pools/missing")
    assert r.status_code == 404 and r.json()["code"] == "pool_not_found"
    assert client.put("/api/map-pools/missing", json=POOL).json()["code"] == "pool_not_found"


def test_remove_takes_the_pool_out_of_the_list(client):
    first, second = save(client), save(client, {**POOL, "name": "Other pool"})
    assert client.delete(f"/api/map-pools/{first['id']}").status_code == 204
    assert client.get("/api/map-pools").json() == [{"id": second["id"], "name": "Other pool"}]
    assert client.get(f"/api/map-pools/{first['id']}").status_code == 404
    assert client.delete(f"/api/map-pools/{first['id']}").json()["code"] == "pool_not_found"


def test_a_pool_needs_a_name(client):
    for name in ("", "   "):
        r = client.post("/api/map-pools", json={**POOL, "name": name})
        assert r.status_code == 422, name
    assert client.get("/api/map-pools").json() == []


def test_the_open_pool_remembers_which_saved_pool_it_is(client):
    saved = save(client)
    draft = {"rows": POOL["rows"], "next_id": 3, "pool_id": saved["id"], "pool_name": POOL["name"]}
    assert client.put("/api/map-pool/draft", json=draft).status_code == 200
    assert client.get("/api/map-pool/draft").json() == draft
