"""How a player taps outside streams is their own choice: no tip asks a single-tapper to alternate (#156)."""

import dataclasses

from osu_coach.domain.player import build_profile
from osu_coach.features.tips.rules import make_tips
from osu_coach.infra.library import analyze_files
from tests.conftest import replay_and_map


def test_single_tapping_outside_streams_gets_no_tip_but_unalternated_streams_still_do():
    names = ["circlecore__legit__legit-12.osr", "osrparse__resources__replay.osr"]
    base = build_profile([analyze_files(*replay_and_map(n)[:2]) for n in names])

    def tapping_tips(**tapping):
        p = dataclasses.replace(base, tapping=dataclasses.replace(base.tapping, press_count=50_000, **tapping))
        return [t.title for t in make_tips(p) if t.category == "Tapping"]

    # the left key takes 90% of every press, and the streams are alternated: nothing to say about the keys
    single_tapper = tapping_tips(
        key_share={"K1": 0.9, "K2": 0.1},
        key_share_other={"K1": 0.97, "K2": 0.03},
        key_share_streams={"K1": 0.52, "K2": 0.48},
        alternation_in_streams=0.95,
    )
    assert not [t for t in single_tapper if "key" in t.lower()]
    # streams tapped with one finger still get their tip
    assert "You don't alternate keys in streams" in tapping_tips(
        key_share={"K1": 0.9, "K2": 0.1}, alternation_in_streams=0.4
    )
