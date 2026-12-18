"""Watching a replay in Detailed Map Analysis, every miss, slider break and missed slider end of the play is on its
timeline, at the moment it happened, so pressing one goes right there (#199)."""

import pandas as pd
import pytest

from osu_coach.domain.analysis.events import events
from osu_coach.domain.analysis.playback import playback
from osu_coach.infra.beatmaps.parser import parse_beatmap_file
from osu_coach.infra.library import analyze_files
from osu_coach.infra.replays.osr import parse_replay_file
from tests.conftest import replay_and_map

PLAY = "circlecore__legit__legit-12.osr"  # hundreds of misses, slider heads missed, slider breaks and ends missed


@pytest.fixture(scope="module")
def play():
    rp, mp, _ = replay_and_map(PLAY)
    return analyze_files(rp, mp), playback(parse_replay_file(rp), parse_beatmap_file(mp))


def test_every_miss_and_combo_break_of_the_play_is_on_the_timeline_when_it_happened(play):
    analysis, pb = play
    marks = [m for m in pb.mistakes if m.kind != "slider_end"]
    sliders = {round(n.time): n for n in pb.notes if n.kind == "slider"}
    happened = events(analysis.notes)
    assert {"miss", "combo break", "slider break"} <= set(happened.what)
    # one mark for each miss and combo break the analysis lists, no more
    assert len(marks) == len(happened.time)
    for t, what in zip(happened.time, happened.what):
        if what == "slider break":  # while the ball was followed: the moment it was left or let go, within the slider
            s = sliders[round(t)]
            assert any(m.kind == "slider_break" and s.time <= m.time <= s.end_time for m in marks), t
        else:  # a note missed, or a slider's head missed: the moment of the note
            kind = "miss" if what == "miss" else "slider_break"
            assert any(m.kind == kind and m.time == pytest.approx(t, abs=1) for m in marks), (t, what)


def test_every_slider_end_missed_is_on_the_timeline_at_the_end_of_its_slider(play):
    analysis, pb = play
    o = pd.DataFrame(analysis.notes.to_columns())
    missed_ends = o[(o["kind"] == "slider") & o["head_hit"].astype(bool) & (o["end_hit"].astype(str) == "False")]
    assert len(missed_ends)
    shown = sorted(m.time for m in pb.mistakes if m.kind == "slider_end")
    assert shown == pytest.approx(sorted(missed_ends["end_time"]), abs=1)


def test_the_moments_say_what_happened_and_come_in_the_order_of_the_play(play):
    _, pb = play
    assert [m.time for m in pb.mistakes] == sorted(m.time for m in pb.mistakes)
    assert all(pb.start <= m.time <= pb.end for m in pb.mistakes)


def test_each_note_I_hit_shows_how_early_or_late_I_hit_it_within_the_window_of_its_judgement(play):
    """The hit error bar under the replay: every circle hit, at how many ms off its time; a 300 inside the 300s'
    window, a 100 inside the 100s', a 50 inside the 50s' (#199)."""
    _, pb = play
    assert pb.hit300 < pb.hit100 < pb.hit50
    circles = [n for n in pb.notes if n.kind == "circle" and n.result >= 0]
    window = {300: pb.hit300, 100: pb.hit100, 50: pb.hit50}
    hit = [n for n in circles if n.result > 0]
    assert len(hit) > 100 and any(n.error < 0 for n in hit) and any(n.error > 0 for n in hit)
    for n in hit:
        assert abs(n.error) <= window[n.result] + 1, (n.time, n.result, n.error)
    assert all(n.error is None for n in circles if n.result == 0 and not n.head_hit)
