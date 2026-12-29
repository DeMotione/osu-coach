"""Starting the app: what is made ready in the background."""

import logging

import pytest

from osu_coach.app.server import prepare_tables
from osu_coach.infra import map_pool, variant_table
from osu_coach.infra.variant_table import POOL_VARIANTS_PATH


@pytest.mark.skipif(not POOL_VARIANTS_PATH.exists(), reason="bundled variant table not built")
def test_the_map_tables_are_unpacked_before_the_first_search(tmp_path, monkeypatch):
    prepare_tables(tmp_path)
    assert list((tmp_path / "recommendations" / "variant-table").glob("*/meta.json"))
    # the search after it only opens them
    monkeypatch.setattr(variant_table, "_unpack", lambda *_: pytest.fail("unpacked again"))
    assert variant_table.load_table(tmp_path) is not None


def test_tables_that_cannot_be_read_do_not_stop_the_app(tmp_path, monkeypatch, caplog):
    def broken(*_args, **_kwargs):
        raise OSError("disk full")

    monkeypatch.setattr(map_pool, "load_pool", broken)
    monkeypatch.setattr(variant_table, "load_table", broken)
    with caplog.at_level(logging.WARNING):
        prepare_tables(tmp_path)
    assert "could not prepare the map tables" in caplog.text
