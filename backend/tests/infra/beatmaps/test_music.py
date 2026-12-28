"""The maps' music kept for the replay player (#199): only the song of a downloaded set, at most CAP_BYTES of them."""

import os
import zipfile

from osu_coach.infra.beatmaps import music


def _osz(path, files):
    with zipfile.ZipFile(path, "w") as z:
        for name, data in files.items():
            z.writestr(name, data)
    return path


def test_takes_only_the_song_out_of_the_set_whatever_its_case(tmp_path):
    osz = _osz(tmp_path / "1.osz", {"Audio.MP3": b"song", "bg.jpg": b"image"})
    assert music.extract_song(osz, "audio.mp3", tmp_path / "1.mp3")
    assert (tmp_path / "1.mp3").read_bytes() == b"song"
    assert not music.extract_song(osz, "other.mp3", tmp_path / "2.mp3")
    assert not music.extract_song(tmp_path / "1.mp3", "audio.mp3", tmp_path / "3.mp3")  # not a zip


def test_forgets_the_songs_heard_longest_ago_past_the_cap(tmp_path):
    for i, age in enumerate([300, 100, 200]):
        p = tmp_path / f"{i}.mp3"
        p.write_bytes(b"x" * 10)
        os.utime(p, (p.stat().st_atime - age, p.stat().st_mtime - age))
    music.trim(tmp_path, cap=20, keep=tmp_path / "0.mp3")
    assert sorted(p.name for p in tmp_path.glob("*.mp3")) == ["0.mp3", "1.mp3"]


def test_downloads_a_set_once_and_keeps_nothing_else_of_it(tmp_path, monkeypatch):
    asked = []

    def fake_download(set_id, dest_dir, progress=None, stop=None):
        asked.append(set_id)
        dest_dir.mkdir(parents=True, exist_ok=True)
        return _osz(dest_dir / f"{set_id}.osz", {"song.ogg": b"music", "map.osu": b"notes"})

    monkeypatch.setattr(music.sources, "download_osz", fake_download)
    got = music.fetch(tmp_path, 7, "song.ogg")
    assert got == tmp_path / "music" / "7.ogg" and got.read_bytes() == b"music"
    assert music.fetch(tmp_path, 7, "song.ogg") == got
    assert asked == [7]
    assert sorted(p.name for p in (tmp_path / "music").iterdir()) == ["7.ogg"]  # the .osz is gone
    assert music.fetch(tmp_path, 0, "song.ogg") is None  # no set: nothing to download
    assert music.fetch(tmp_path, 8, "song.txt") is None
    assert asked == [7]
