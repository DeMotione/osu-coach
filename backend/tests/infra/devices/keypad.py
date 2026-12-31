"""A SayoDevice O3C as hidapi shows it: three keys, answering as the real one does."""

from osu_coach.infra.devices import sayo

# the real keypad's answer to INFO (firmware 0x093E), as read over USB; the rest of the 1024 bytes are zeros
INFO = "2212e9ac2b00000004003e090000005500001108010203050d0e10111215161718191a1c1d1e1f2021222325262728"


def key_bytes(trigger=400, release=300, rt=1, upper=400, lower=3800, rt_trigger=300, rt_release=300, stroke=80):
    adc = bytes.fromhex("787400007774 1a28".replace(" ", ""))
    tail = b"".join(v.to_bytes(2, "little") for v in (trigger, release, upper, lower, rt_trigger, rt_release))
    return adc + bytes([stroke, rt, 0, 0]) + tail


class Keypad:
    """``hid`` as :func:`sayo.read` uses it."""

    def __init__(self, keys=None, page=0xFF12, silent=False, locked=False, product="SayoDevice O3C"):
        self.keys = [key_bytes()] * 3 if keys is None else keys
        self.page, self.silent, self.locked, self.product = page, silent, locked, product
        self.sent: list[bytes] = []
        self.answers: list[bytes] = []
        self.closed = False

    def enumerate(self, vendor, _product):
        other = {"usage_page": 0x01, "path": b"keyboard", "product_string": self.product}
        return [other, {"usage_page": self.page, "path": b"vendor", "product_string": self.product}]

    def device(self):
        return self

    def open_path(self, path):
        assert path == b"vendor"  # never the keyboard itself
        if self.locked:
            raise OSError("open failed")

    def close(self):
        self.closed = True

    def write(self, packet):
        self.sent.append(packet)
        command, index = packet[6], packet[7]
        self.answers.append(self.report(0xFF, 0, b"\x01\x02", echo=0))  # what it reports on its own
        if self.silent:
            return len(packet)
        if command == sayo.INFO:
            self.answers.append(bytes.fromhex(INFO).ljust(1024, b"\0"))
        elif index < len(self.keys):
            self.answers.append(self.report(command, index, self.keys[index]))
        else:
            self.answers.append(self.report(command, index, b"", status=0x10))
        return len(packet)

    def report(self, command, index, data, status=0, echo=sayo.ECHO):
        b = bytearray(1024)
        b[0], b[1], b[4], b[5], b[6], b[7] = 0x22, echo, 4 + len(data), status << 2, command, index
        b[8 : 8 + len(data)] = data
        b[2:4] = sayo._checksum(b).to_bytes(2, "little")
        return bytes(b)

    def read(self, _size, _timeout):
        return list(self.answers.pop(0)) if self.answers else []
