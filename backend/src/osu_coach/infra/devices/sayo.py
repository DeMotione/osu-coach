"""Read a SayoDevice keypad's key settings over USB, as its web configurator (sayodevice.com) does.

The keypad answers packets on a vendor HID interface: usage page 0xFF12 (reports of 1024 bytes) or 0xFF11 (64 bytes)::

    report id | 0x12 | checksum u16 | length + status << 10 u16 | command u8 | index u8 | data, zeros to the end

The checksum is the sum of the report's 16-bit words with the checksum as 0. Two commands are used: 0x00 (which commands
the device knows) and 0x1C (the settings of key ``index``, 24 bytes). **0x1C with data writes the settings**, so
:func:`request` can't take any: every packet sent from here has the length of a question. Values are µm, the stroke is in
steps of 0.05 mm. Read from an O3C (firmware 0x093E); a device that doesn't list 0x1C is left alone.
"""

from __future__ import annotations

import logging
import sys
import threading
import time
from dataclasses import dataclass

from osu_coach.infra.devices import detection_off

log = logging.getLogger("osu_coach.infra.devices.sayo")

VENDOR = 0x8089
CHANNELS = {0xFF12: (0x22, 1024), 0xFF11: (0x21, 64)}  # usage page: report id, its bytes; the first that answers
ECHO = 0x12
HEAD = 8  # bytes before a packet's data
INFO, KEY = 0x00, 0x1C
KNOWN_FROM = 12  # where the known commands start in the data of INFO
KEY_BYTES = 24
MOST_KEYS = 8
ANSWER_S = 0.3
_one_at_a_time = threading.Lock()


class Unreadable(Exception):
    """A SayoDevice is there, but its settings can't be read."""


@dataclass(frozen=True)
class Key:
    """One key's settings, named as in the configurator (mm)."""

    stroke: float
    trigger: float
    release: float
    rt: bool
    full_stroke: bool
    rt_trigger: float
    rt_release: float
    rt_upper: float
    rt_lower: float


@dataclass(frozen=True)
class Keypad:
    name: str
    keys: list[Key]


def _u16(b: bytes, at: int) -> int:
    return b[at] | b[at + 1] << 8


def _checksum(report: bytes) -> int:
    return (sum(_u16(report, i) for i in range(0, len(report), 2)) - _u16(report, 2)) & 0xFFFF


def request(command: int, index: int, report_id: int = 0x22, size: int = 1024) -> bytes:
    """The packet asking for ``command``: a question, without data."""
    b = bytearray(size)
    b[0], b[1], b[4], b[6], b[7] = report_id, ECHO, 4, command, index
    b[2:4] = _checksum(b).to_bytes(2, "little")
    return bytes(b)


def answer(report: bytes, command: int, index: int, report_id: int = 0x22) -> bytes | None:
    """The data of ``report`` when it answers that question (empty: the device refused it), else None."""
    if len(report) < HEAD or len(report) % 2 or report[0] != report_id or report[1] != ECHO:
        return None
    if (report[6], report[7]) != (command, index) or _checksum(report) != _u16(report, 2):
        return None
    length, status = _u16(report, 4) & 0x3FF, report[5] >> 2
    return b"" if status else report[HEAD : 4 + length]


def key_of(data: bytes) -> Key:
    def mm(at: int) -> float:
        return round(_u16(data, at) / 1000, 3)

    return Key(
        stroke=round(data[8] * 0.05, 2),
        trigger=mm(12),
        release=mm(14),
        rt=data[9] != 0,
        full_stroke=data[9] >= 2,
        rt_trigger=mm(20),
        rt_release=mm(22),
        rt_upper=mm(16),
        rt_lower=mm(18),
    )


def _hid():
    """The USB library, or None where it isn't there. Linux: its hidraw flavour (the other one would take the keypad away
    from the system). macOS opens a device for one program alone: not read there."""
    try:
        if sys.platform == "linux":
            import hidraw as hid
        elif sys.platform == "win32":
            import hid
        else:
            return None
    except ImportError:
        log.warning("hidapi is not installed: a SayoDevice can't be read")
        return None
    return hid


def _ask(device, command: int, index: int, report_id: int, size: int) -> bytes | None:
    if device.write(request(command, index, report_id, size)) < 0:
        return None
    until = time.monotonic() + ANSWER_S
    while (left := until - time.monotonic()) > 0:  # the keypad also reports on its own, and answers the web page
        data = answer(bytes(device.read(size, max(1, int(left * 1000)))), command, index, report_id)
        if data is not None:
            return data
    return None


def _keys(device, report_id: int, size: int) -> list[Key]:
    info = _ask(device, INFO, 0, report_id, size)
    if not info or KEY not in info[KNOWN_FROM:]:
        return []
    keys: list[Key] = []
    for i in range(MOST_KEYS):
        data = _ask(device, KEY, i, report_id, size)
        if not data or len(data) < KEY_BYTES:  # no such key: that was the last one
            break
        keys.append(key_of(data))
    return keys


def read(hid=None) -> Keypad | None:
    """The SayoDevice plugged in and its keys' settings; None: there is none. Raises :class:`Unreadable`."""
    if hid is None:
        hid = None if detection_off() else _hid()
        if hid is None:
            return None
    with _one_at_a_time:
        try:
            found = [d for d in hid.enumerate(VENDOR, 0) if d["usage_page"] in CHANNELS]
        except OSError:
            log.warning("the USB devices couldn't be listed", exc_info=True)
            return None
        found = [d for d in found if "sayo" in f"{d.get('manufacturer_string')} {d.get('product_string')}".lower()]
        if not found:
            return None
        opened = False
        for d in sorted(found, key=lambda d: list(CHANNELS).index(d["usage_page"])):
            device = hid.device()
            try:
                device.open_path(d["path"])
                opened = True
                if keys := _keys(device, *CHANNELS[d["usage_page"]]):
                    return Keypad(d.get("product_string") or "SayoDevice", keys)
            except (OSError, ValueError):
                log.info("no answer from the SayoDevice", exc_info=True)
            finally:
                device.close()
    raise Unreadable(
        "It didn't answer. It may be a model without adjustable keys, or need a firmware update."
        if opened
        else "Your system doesn't let osu! coach read it."
    )
