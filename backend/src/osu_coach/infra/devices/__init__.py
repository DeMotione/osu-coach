"""What the player's devices and their drivers are set to, read from the device or the driver's own settings file. Nothing
here ever changes a setting."""

import os


def detection_off() -> bool:
    """``OSU_COACH_NO_AUTODETECT`` (tests): this computer's devices are left alone."""
    return os.environ.get("OSU_COACH_NO_AUTODETECT", "").strip() not in ("", "0")
