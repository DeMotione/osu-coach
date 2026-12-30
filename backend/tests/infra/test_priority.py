"""Work nobody waits for runs at a lower priority."""

import concurrent.futures as cf
import multiprocessing
import os
import sys
import threading

import pytest

from osu_coach.infra import priority


def thread_priority() -> int:
    """How far the calling thread is below the normal priority (0: not)."""
    if os.name == "nt":
        k = priority._kernel32()
        return -k.GetThreadPriority(k.GetCurrentThread())
    return os.getpriority(os.PRIO_PROCESS, threading.get_native_id())


def process_is_low() -> bool:
    if os.name == "nt":
        k = priority._kernel32()
        return k.GetPriorityClass(k.GetCurrentProcess()) == 0x4000
    return os.nice(0) >= priority.NICE


def test_a_worker_process_runs_at_a_lower_priority():
    ctx = multiprocessing.get_context("spawn")
    with cf.ProcessPoolExecutor(1, mp_context=ctx, initializer=priority.lower_process) as pool:
        assert pool.submit(process_is_low).result()


@pytest.mark.skipif(sys.platform not in ("win32", "linux"), reason="no priorities of threads")
def test_only_the_thread_that_asks_is_lowered():
    before = thread_priority()
    seen = []

    def work():
        priority.lower_thread()
        seen.append(thread_priority())

    t = threading.Thread(target=work)
    t.start()
    t.join()
    assert seen[0] > before and thread_priority() == before
