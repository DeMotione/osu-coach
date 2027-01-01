import pytest

from osu_coach.infra.devices import sayo
from tests.infra.devices.keypad import INFO, Keypad, key_bytes


def test_the_packets_are_those_the_configurator_sends():
    assert sayo.request(sayo.INFO, 0)[:8].hex() == "2212261204000000"
    assert [sayo.request(sayo.KEY, i)[:8].hex() for i in range(3)] == [
        "2212421204001c00",
        "2212421304001c01",
        "2212421404001c02",
    ]
    assert len(sayo.request(sayo.KEY, 0)) == 1024 and len(sayo.request(sayo.KEY, 0, 0x21, 64)) == 64


def test_a_real_answer_is_understood():
    info = sayo.answer(bytes.fromhex(INFO).ljust(1024, b"\0"), sayo.INFO, 0)
    assert info is not None and sayo.KEY in info[sayo.KNOWN_FROM :]


def test_every_keys_settings_are_read():
    pad = Keypad([key_bytes(), key_bytes(trigger=250, release=200, rt=0), key_bytes(rt=2, stroke=70)])
    found = sayo.read(pad)
    assert found.name == "SayoDevice O3C" and len(found.keys) == 3 and pad.closed
    assert found.keys[0] == sayo.Key(4.0, 0.4, 0.3, True, False, 0.3, 0.3, 0.4, 3.8)
    assert (found.keys[1].trigger, found.keys[1].release, found.keys[1].rt) == (0.25, 0.2, False)
    assert (found.keys[2].stroke, found.keys[2].rt, found.keys[2].full_stroke) == (3.5, True, True)


def test_nothing_but_questions_is_ever_sent():
    pad = Keypad()
    sayo.read(pad)
    assert pad.sent
    for packet in pad.sent:
        assert packet[4:6] == b"\x04\x00"  # four bytes long: with more, 0x1C would write the settings
        assert packet[6] in (sayo.INFO, sayo.KEY)
        assert not any(packet[8:])


def test_a_damaged_answer_is_not_believed():
    good = Keypad().report(sayo.KEY, 0, key_bytes())
    assert sayo.answer(good, sayo.KEY, 0) == key_bytes()
    bad = bytearray(good)
    bad[20] ^= 1
    assert sayo.answer(bytes(bad), sayo.KEY, 0) is None
    assert sayo.answer(good, sayo.KEY, 1) is None and sayo.answer(b"", sayo.KEY, 0) is None


def test_no_keypad_and_one_that_cant_be_read(monkeypatch):
    monkeypatch.setattr(sayo, "ANSWER_S", 0.01)
    assert sayo.read(Keypad(page=0x01)) is None
    assert sayo.read(Keypad(product="WIN 60 HE")) is None  # the same maker's chip in a keyboard
    with pytest.raises(sayo.Unreadable, match="didn't answer"):
        sayo.read(Keypad(silent=True))
    with pytest.raises(sayo.Unreadable, match="doesn't let"):
        sayo.read(Keypad(locked=True))


def test_the_tests_never_touch_a_real_keypad():
    assert sayo.read() is None
