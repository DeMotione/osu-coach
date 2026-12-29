"""settings.json while another thread of the app has it open: Windows then refuses to replace or to open it."""

import os
import threading
from pathlib import Path

import pytest

from osu_coach.infra import settings
from osu_coach.infra.settings import load_settings, save_settings


def _refuse_first(monkeypatch, owner, name: str, times: int):
    real, left = getattr(owner, name), [times]

    def refused(*args, **kwargs):
        if left[0] > 0:
            left[0] -= 1
            raise PermissionError(5, "Access is denied")
        return real(*args, **kwargs)

    monkeypatch.setattr(owner, name, refused)


def test_a_change_is_saved_once_the_file_is_free_again(tmp_path, monkeypatch):
    save_settings({"rating_engine": "irt"}, tmp_path)
    _refuse_first(monkeypatch, os, "replace", 3)
    save_settings({"rating_engine": "comfort"}, tmp_path)
    assert load_settings(tmp_path) == {"rating_engine": "comfort"}


def test_a_refused_read_is_not_an_empty_file(tmp_path, monkeypatch):
    save_settings({"player": "Mot1one"}, tmp_path)
    _refuse_first(monkeypatch, Path, "read_text", 3)
    assert load_settings(tmp_path) == {"player": "Mot1one"}


def test_a_file_that_stays_refused_is_an_error_not_a_hang(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "BUSY_WAIT_S", 0)
    _refuse_first(monkeypatch, os, "replace", 10_000)
    with pytest.raises(PermissionError):
        save_settings({}, tmp_path)


def test_saving_while_other_threads_read(tmp_path):
    save_settings({"n": -1}, tmp_path)
    done, empty = threading.Event(), []

    def read():
        while not done.is_set():
            if "n" not in load_settings(tmp_path):
                empty.append(1)

    readers = [threading.Thread(target=read) for _ in range(3)]
    for t in readers:
        t.start()
    try:
        for n in range(200):
            save_settings({"n": n}, tmp_path)
    finally:
        done.set()
        for t in readers:
            t.join()
    assert load_settings(tmp_path) == {"n": 199} and not empty
