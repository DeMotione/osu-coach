"""Run the app: the API and the web app on http://localhost:<port>, for this computer only."""

from __future__ import annotations

import argparse
import json
import logging
import socket
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path

from osu_coach.config import DEFAULT_PORT

BIND = "127.0.0.1"
log = logging.getLogger(__name__)


def _port_in_use(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        return s.connect_ex((BIND, port)) == 0


def _is_osu_coach(port: int) -> bool:
    try:
        with urllib.request.urlopen(f"http://{BIND}:{port}/api/health", timeout=2) as r:
            return json.loads(r.read().decode()).get("status") == "ok"
    except (OSError, ValueError):
        return False


def prepare_tables(cache_dir: Path) -> None:
    """Read the bundled map tables ahead of the first search that needs them (Play Goals, playlists with mods): the
    first time on a computer they are unpacked into the data folder, which took that search five seconds or more. A
    search that comes earlier waits for the same work, it isn't done twice."""
    from osu_coach.infra.map_pool import load_pool
    from osu_coach.infra.pp_table import load_pp_table
    from osu_coach.infra.variant_table import load_table

    try:
        load_table(cache_dir)
        load_pp_table()
        load_pool(cache_dir=cache_dir)
    except Exception:  # noqa: BLE001 - it only saves time: the search reads them itself and says what is wrong
        log.warning("could not prepare the map tables", exc_info=True)


def serve(port: int = DEFAULT_PORT, open_browser: bool = True) -> int:
    import uvicorn

    from osu_coach.app.factory import create_app

    url = f"http://localhost:{port}"
    if _port_in_use(port):
        if _is_osu_coach(port):
            print(f"osu! coach is already running: {url}", flush=True)
            if open_browser:
                webbrowser.open(url)
            return 0
        print(
            f"Port {port} is used by another program. Start with another port, e.g. --port {port + 1}.", file=sys.stderr
        )
        return 1
    app = create_app()
    server = uvicorn.Server(uvicorn.Config(app, host=BIND, port=port, log_level="warning", timeout_graceful_shutdown=3))

    def when_started():
        for _ in range(300):
            if server.started:
                print(f"osu! coach is running at {url} — close this window to quit.", flush=True)
                if open_browser:
                    webbrowser.open(url)
                prepare_tables(app.state.workspace.cache_dir)
                return
            if server.should_exit:
                return
            time.sleep(0.1)

    threading.Thread(target=when_started, daemon=True).start()
    server.run()
    return 0


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="osu-coach-api", description="Run the osu! coach API and web app.")
    ap.add_argument("--port", type=int, default=DEFAULT_PORT)
    ap.add_argument("--open", action="store_true", help="open the app in the browser")
    args = ap.parse_args(argv)
    logging.basicConfig(level=logging.WARNING, format="%(levelname)s %(name)s: %(message)s")
    return serve(port=args.port, open_browser=args.open)
