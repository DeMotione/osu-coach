"""Let osu! go first: work nobody waits for runs at a lower priority than the game (and than the app's own answers).

A lower priority costs nothing while a processor is free; it only says who waits when none is. Each function is best
effort: where the system refuses, the work runs at the normal priority.
"""

from __future__ import annotations

import os
import sys
import threading

NICE = 5  # POSIX
_BELOW_NORMAL_PRIORITY_CLASS = 0x4000  # Windows, a process
_THREAD_PRIORITY_LOWEST = -2  # Windows, a thread within its process


def _kernel32():
    import ctypes
    from ctypes import wintypes

    k = ctypes.WinDLL("kernel32", use_last_error=True)
    k.GetCurrentProcess.restype = k.GetCurrentThread.restype = wintypes.HANDLE
    k.SetPriorityClass.argtypes = [wintypes.HANDLE, wintypes.DWORD]
    k.GetPriorityClass.argtypes = [wintypes.HANDLE]
    k.SetThreadPriority.argtypes = [wintypes.HANDLE, ctypes.c_int]
    k.GetThreadPriority.argtypes = [wintypes.HANDLE]
    return k


def lower_process() -> None:
    """This whole process, for good: a worker process calls it as it starts."""
    try:
        if os.name == "nt":
            k = _kernel32()
            k.SetPriorityClass(k.GetCurrentProcess(), _BELOW_NORMAL_PRIORITY_CLASS)
        else:
            os.nice(NICE)
    except (AttributeError, OSError):
        pass


def lower_thread() -> None:
    """The calling thread only, for good (Linux lets nobody raise it again): for a thread that does nothing else.
    macOS has priorities for whole processes only: nothing happens there."""
    try:
        if os.name == "nt":
            k = _kernel32()
            k.SetThreadPriority(k.GetCurrentThread(), _THREAD_PRIORITY_LOWEST)
        elif sys.platform == "linux":  # a thread has a nice value of its own there
            os.setpriority(os.PRIO_PROCESS, threading.get_native_id(), NICE)
    except (AttributeError, OSError):
        pass
