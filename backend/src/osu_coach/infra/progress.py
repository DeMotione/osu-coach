"""Progress by month, kept in SQLite (``progress.sqlite`` in the osu-coach data folder).

Every analysed replay is stored as one row (map, stars, accuracy, misses, ...): the history stays even
when replays or the analysis cache are deleted later. Per month and player:

* from those rows: plays, maps (and maps played for the first time), play time, star rating (average,
  comfortable, hardest clean pass / full combo), accuracy, misses, UR;
* from the analyses themselves (months with 5+ plays): skill scores and stream speed. Skill scores are the
  Overview's skill ratings, every month's measured against ONE reference (the comfort level of all the
  player's replays) so months can be compared; see :mod:`osu_coach.domain.progress.periods`.
* and the star levels of every period (``stars_<skill>``, with their range): the Star Levels engine fitted to the
  period's plays. They need no common reference, so a period is fitted again only when its own plays (or the code)
  changed (``star_basis``): a new play refits its day, week, month and rolling days, not the whole history.

A new play has every period's skill scores rated again (seconds of work), so after an automatic analysis, while the
player may be in the next map, they are left for later: ``scores_due`` names the histories that wait, and
:func:`catch_up` does them once osu! is closed, or before a page shows them.

Each osu! version (``client``: stable / lazer) has a history of its own (#189): the numbers worked out from the plays
are kept per player and version, and a history is read for one version (by default the one the player saved most
plays of). A row saved before the version was kept counts as stable.
"""

from __future__ import annotations

import datetime as dt
import hashlib
import math
import sqlite3
import threading
from collections.abc import Callable, Iterable, Sequence
from pathlib import Path

import pandas as pd

from osu_coach.config import default_cache_dir
from osu_coach.domain.analysis.models import ReplayMeta
from osu_coach.domain.player import PlaySummary, comfort
from osu_coach.domain.player.constants import SKILLS
from osu_coach.domain.player.levels import CLEAN_PASS_MISSES_PER_100
from osu_coach.domain.progress.periods import (
    FEW_PLAYS,
    ROLLING,
    SKILL_REFERENCE,
    STAR_PREFIX,
    Metric,
    month_of,
    period_groups,
    period_metrics,
    period_of,
    play_label,
    star_metrics,
    utc,
)
from osu_coach.infra import clock
from osu_coach.infra.code_fingerprint import fingerprint

DB_FILE = "progress.sqlite"
SCHEMA_VERSION = 3  # 2: hp, path; 3: the numbers worked out per osu! version (client)
# replays table column -> meta key
COLUMNS = {
    "player": "player",
    "beatmap_md5": "beatmap_md5",
    "beatmap_id": "beatmap_id",
    "beatmapset_id": "beatmapset_id",
    "artist": "artist",
    "title": "title",
    "version": "version",
    "creator": "creator",
    "mods": "mod_string",
    "rate": "rate",
    "client": "client",
    "stars": "stars",
    "aim_stars": "aim",
    "speed_stars": "speed",
    "bpm": "bpm",
    "length_s": "length_s",
    "ar": "ar",
    "od": "od",
    "cs": "cs",
    "accuracy": "accuracy",
    "n300": "n300",
    "n100": "n100",
    "n50": "n50",
    "nmiss": "nmiss",
    "head_misses": "head_misses",
    "n_objects": "n_objects",
    "n_played": "n_played",
    "completed": "completed",
    "max_combo": "max_combo",
    "map_max_combo": "map_max_combo",
    "ur": "ur",
    "score": "score",
    "hp": "hp",
    "path": "source_path",
}
TEXT_COLUMNS = ("player", "beatmap_md5", "artist", "title", "version", "creator", "mods", "client", "path")
SCHEMA = f"""
CREATE TABLE IF NOT EXISTS replays (
    key TEXT PRIMARY KEY, played_at TEXT, month TEXT NOT NULL, added_at TEXT,
    {", ".join(f"{c} {'TEXT' if c in TEXT_COLUMNS else 'REAL'}" for c in COLUMNS)}
);
CREATE INDEX IF NOT EXISTS replays_player_month ON replays (player, month);
CREATE TABLE IF NOT EXISTS month_basis (
    player TEXT NOT NULL, client TEXT NOT NULL, basis TEXT NOT NULL, PRIMARY KEY (player, client)
);
CREATE TABLE IF NOT EXISTS month_metrics (
    player TEXT NOT NULL, client TEXT NOT NULL, month TEXT NOT NULL, name TEXT NOT NULL, value REAL, n INTEGER,
    updated_at TEXT, PRIMARY KEY (player, client, month, name)
);
CREATE TABLE IF NOT EXISTS star_basis (
    player TEXT NOT NULL, client TEXT NOT NULL, month TEXT NOT NULL, basis TEXT NOT NULL,
    PRIMARY KEY (player, client, month)
);
CREATE TABLE IF NOT EXISTS scores_due (player TEXT NOT NULL, client TEXT NOT NULL, PRIMARY KEY (player, client));
"""
_working = threading.Lock()  # one rebuild at a time: a page that needs the scores waits for the one that runs
_CLIENT = "COALESCE(client, 'stable')"  # a saved play's osu! version (rows saved before it was kept: stable)
_NOT_STARS = (
    f"substr(name, 1, {len(STAR_PREFIX)}) != '{STAR_PREFIX}'"  # the metrics the star levels' rebuild leaves alone
)
_ONLY_STARS = f"substr(name, 1, {len(STAR_PREFIX)}) = '{STAR_PREFIX}'"


def db_path(cache_dir=None) -> Path:
    return Path(cache_dir or default_cache_dir()) / DB_FILE


def connect(cache_dir=None) -> sqlite3.Connection:
    path = db_path(cache_dir)
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path)
    _set_aside_unversioned(conn)
    conn.executescript(SCHEMA)
    have = {r[1] for r in conn.execute("PRAGMA table_info(replays)")}
    with conn:  # databases from older versions: add the new columns (filled in when a replay is analysed again)
        for c in COLUMNS:
            if c not in have:
                conn.execute(f"ALTER TABLE replays ADD COLUMN {c} {'TEXT' if c in TEXT_COLUMNS else 'REAL'}")
    _restore_unversioned(conn)
    conn.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
    return conn


OLD_METRICS = "month_metrics_v2"  # the numbers of a database before schema 3, while they are moved


def _set_aside_unversioned(conn: sqlite3.Connection) -> None:
    """A database before schema 3 kept the numbers worked out per player only, of both osu! versions together: they
    are set aside (:func:`_restore_unversioned` moves them back), and the bases go, so the next analysis of each
    version works its own numbers out."""
    have = {r[1] for r in conn.execute("PRAGMA table_info(month_metrics)")}
    if not have or "client" in have:
        return
    with conn:
        conn.execute(f"ALTER TABLE month_metrics RENAME TO {OLD_METRICS}")
        conn.execute("DROP TABLE IF EXISTS month_basis")
        conn.execute("DROP TABLE IF EXISTS star_basis")


def _restore_unversioned(conn: sqlite3.Connection) -> None:
    """The numbers set aside by :func:`_set_aside_unversioned`, as those of the version each player saved most plays
    of: kept until that version is analysed again (the plays of months whose analyses are gone can't be rated anew)."""
    if not conn.execute("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", (OLD_METRICS,)).fetchone():
        return
    main = (
        "SELECT COALESCE(r.client, 'stable') AS c FROM replays r WHERE r.player = m.player "
        "GROUP BY c ORDER BY COUNT(*) DESC, c LIMIT 1"
    )
    with conn:
        conn.execute(
            f"INSERT OR IGNORE INTO month_metrics SELECT m.player, COALESCE(({main}), 'stable'), m.month, m.name, "
            f"m.value, m.n, m.updated_at FROM {OLD_METRICS} m"
        )
        conn.execute(f"DROP TABLE {OLD_METRICS}")


def main_version(conn: sqlite3.Connection, player: str) -> str:
    """The osu! version the player saved most plays of (stable when none): whose history is read by default."""
    row = conn.execute(
        f"SELECT {_CLIENT} AS c FROM replays WHERE player = ? GROUP BY c ORDER BY COUNT(*) DESC, c LIMIT 1", (player,)
    ).fetchone()
    return row[0] if row else "stable"


def _text(v) -> str | None:
    """A text column of a saved play; None for a missing value (None / NaN)."""
    return None if v is None or (isinstance(v, float) and math.isnan(v)) else str(v)


def _value(v):
    if v is None or isinstance(v, (str, int)):
        return v
    try:
        f = float(v)
    except (TypeError, ValueError):
        return str(v)
    return None if math.isnan(f) else f


def record(conn: sqlite3.Connection, analyses, tz=None) -> int:
    """Store (or refresh) one row per analysed replay. Returns how many replays were new."""
    before = conn.execute("SELECT COUNT(*) FROM replays").fetchone()[0]
    now = clock.now().isoformat(timespec="seconds")
    cols = list(COLUMNS)
    sql = (
        f"INSERT INTO replays (key, played_at, month, added_at, {', '.join(cols)}) "
        f"VALUES ({', '.join('?' * (len(cols) + 4))}) ON CONFLICT(key) DO UPDATE SET "
        + ", ".join(f"{c} = excluded.{c}" for c in ["played_at", "month"] + cols)
    )
    rows = []
    for a in analyses:
        m = a.meta.to_dict()
        rows.append(
            [a.key, utc(m["date"]).isoformat(), month_of(m["date"], tz or clock.local_tz()), now]
            + [_value(m.get(COLUMNS[c])) for c in cols]
        )
    with conn:
        conn.executemany(sql, rows)
    return conn.execute("SELECT COUNT(*) FROM replays").fetchone()[0] - before


def saved_plays(conn: sqlite3.Connection, a) -> pd.DataFrame:
    """The saved plays of ``a``'s player on ``a``'s map, on ``a``'s osu! version."""
    return pd.read_sql_query(
        f"SELECT * FROM replays WHERE player = ? AND beatmap_md5 = ? AND {_CLIENT} = ?",
        conn,
        params=(a.meta.player, a.meta.beatmap_md5, a.meta.client or "stable"),
    )


def players(conn: sqlite3.Connection, client: str | None = None) -> list[tuple[str, int]]:
    """The players with saved plays (of osu! version ``client``; None: of any), most plays first."""
    where, params = (f"WHERE {_CLIENT} = ?", (client,)) if client else ("", ())
    sql = f"SELECT player, COUNT(*) FROM replays {where} GROUP BY player ORDER BY COUNT(*) DESC, player"
    return [(p or "", n) for p, n in conn.execute(sql, params)]


def _versions(plays: Sequence[PlaySummary], player: str, client: str | None) -> dict[str, list[PlaySummary]]:
    """The player's ``plays`` by osu! version (``client``: of that one only)."""
    out: dict[str, list[PlaySummary]] = {}
    for a in plays:
        if a.meta.player == (player or "") and (client is None or a.meta.client == client):
            out.setdefault(a.meta.client or "stable", []).append(a)
    return out


def rebuild_months(
    conn: sqlite3.Connection, player: str, plays: Sequence[PlaySummary], tz=None, client: str | None = None
) -> None:
    """Skill scores (rated at the comfort level of all of the player's ``plays`` of the osu! version) and stream speed
    per month, of every version of the plays (``client``: of that one only)."""
    now = clock.now().isoformat(timespec="seconds")
    for version, analyses in _versions(plays, player, client).items():
        for month, rows in period_metrics(analyses, tz or clock.local_tz()).items():
            with conn:
                conn.execute(
                    f"DELETE FROM month_metrics WHERE player = ? AND client = ? AND month = ? AND {_NOT_STARS}",
                    (player, version, month),
                )
                if rows:
                    conn.executemany(
                        "INSERT INTO month_metrics VALUES (?, ?, ?, ?, ?, ?, ?)",
                        [(player, version, month, name, _value(value), n, now) for name, value, n in rows],
                    )


def rebuild_stars(
    conn: sqlite3.Connection, player: str, plays: Sequence[PlaySummary], tz=None, client: str | None = None
) -> int:
    """The star levels of every period of the player's ``plays``, per osu! version (``client``: of that one only),
    fitted again only where the period's plays (or the code) changed; periods left without plays lose theirs.
    Returns how many periods were fitted."""
    zone = tz or clock.local_tz()
    now = clock.now().isoformat(timespec="seconds")
    fitted = 0
    for version, analyses in _versions(plays, player, client).items():
        groups = period_groups(analyses, zone)
        who = (player, version)
        saved = dict(conn.execute("SELECT month, basis FROM star_basis WHERE player = ? AND client = ?", who))
        for key, group in groups.items():
            basis = _basis([a.key for a in group], zone, "stars")
            if saved.get(key) == basis:
                continue
            rows = star_metrics(group) or []
            fitted += 1
            with conn:
                conn.execute(
                    f"DELETE FROM month_metrics WHERE player = ? AND client = ? AND month = ? AND {_ONLY_STARS}",
                    (*who, key),
                )
                conn.executemany(
                    "INSERT INTO month_metrics VALUES (?, ?, ?, ?, ?, ?, ?)",
                    [(*who, key, name, _value(value), n, now) for name, value, n in rows],
                )
                conn.execute("INSERT OR REPLACE INTO star_basis VALUES (?, ?, ?, ?)", (*who, key, basis))
        with conn:
            for key in set(saved) - set(groups):
                conn.execute(
                    f"DELETE FROM month_metrics WHERE player = ? AND client = ? AND month = ? AND {_ONLY_STARS}",
                    (*who, key),
                )
                conn.execute("DELETE FROM star_basis WHERE player = ? AND client = ? AND month = ?", (*who, key))
    return fitted


def _basis(keys: Iterable[str], tz, kind: str = "") -> str:
    """What a player's months are made from: their plays, the code that rates them and the time zone of the months."""
    digest = hashlib.sha256("\n".join(sorted(keys)).encode())
    digest.update(f"|{fingerprint('osu_coach.domain')}|{tz}|{kind}".encode())
    return digest.hexdigest()


def update(
    cache_dir,
    analyses: Sequence[PlaySummary],
    load_cached: Callable[[list[str]], Iterable[PlaySummary]] | None = None,
    tz=None,
    scores_later: bool = False,
) -> list[str]:
    """Store new plays and recompute the months of their players, on the osu! versions they were played on.
    ``load_cached(keys)`` returns the summaries of plays stored before but not analysed this time. ``scores_later``:
    the star levels now, the skill scores when :func:`catch_up` is called."""
    zone = tz or clock.local_tz()
    with _working:
        conn = connect(cache_dir)
        try:
            record(conn, analyses, zone)
            histories = sorted({(a.meta.player, a.meta.client or "stable") for a in analyses})
            for who in histories:
                have = {a.key: a for a in analyses if (a.meta.player, a.meta.client or "stable") == who}
                _rate(conn, who, have, load_cached, zone, scores_later)
            return sorted({player for player, _ in histories})
        finally:
            conn.close()


def catch_up(cache_dir, load_cached: Callable[[list[str]], Iterable[PlaySummary]], tz=None) -> bool:
    """Rate the skill scores an :func:`update` left for later; False when none waited (then it costs next to
    nothing)."""
    if not db_path(cache_dir).exists():
        return False
    due = "SELECT player, client FROM scores_due ORDER BY player, client"
    conn = connect(cache_dir)
    try:
        if not conn.execute(due).fetchone():
            return False
        with _working:
            waiting = conn.execute(due).fetchall()  # again: another call may have done them meanwhile
            for who in waiting:
                _rate(conn, who, {}, load_cached, tz or clock.local_tz())
        return bool(waiting)
    finally:
        conn.close()


def _rate(
    conn: sqlite3.Connection, who: tuple[str, str], have: dict[str, PlaySummary], load_cached, zone, scores_later=False
) -> None:
    """The skill scores and star levels of one history (player, osu! version), unless they are up to date. ``have``:
    the summaries at hand; the history's others come from ``load_cached``."""
    keys = [k for (k,) in conn.execute(f"SELECT key FROM replays WHERE player = ? AND {_CLIENT} = ?", who)]
    # every month is rated against all the player's plays of the version: built again only when they (or the
    # code) changed, not on every analysis of the same replays (it was most of a repeated analysis, #95)
    basis = _basis(keys, zone)
    same = conn.execute("SELECT basis FROM month_basis WHERE player = ? AND client = ?", who).fetchone()
    stars = conn.execute("SELECT 1 FROM star_basis WHERE player = ? AND client = ? LIMIT 1", who).fetchone()
    if same != (basis,) or not stars:
        older = load_cached([k for k in keys if k not in have]) if load_cached else []
        plays = list(have.values()) + list(older)
        if not scores_later:
            rebuild_months(conn, who[0], plays, zone, who[1])
        rebuild_stars(conn, who[0], plays, zone, who[1])
        if scores_later:
            with conn:
                conn.execute("INSERT OR IGNORE INTO scores_due VALUES (?, ?)", who)
            return
    with conn:
        conn.execute("INSERT OR REPLACE INTO month_basis VALUES (?, ?, ?)", (*who, basis))
        conn.execute("DELETE FROM scores_due WHERE player = ? AND client = ?", who)


def monthly(conn: sqlite3.Connection, player: str, client: str | None = None) -> pd.DataFrame:
    """One row per month with plays: counts, star rating, accuracy, skills (``skill_<name>``) etc.; ``client``: see
    :func:`by_period`."""
    return by_period(conn, player, "month", client=client)


def by_period(
    conn: sqlite3.Connection,
    player: str,
    period: str = "month",
    since: dt.date | None = None,
    until: dt.date | None = None,
    tz=None,
    rolling: bool = False,
    keys=None,
    metrics: pd.DataFrame | None = None,
    client: str | None = None,
) -> pd.DataFrame:
    """Like :func:`monthly`, per ``period`` ("month", "week" or "day"; the ``month`` column holds the period's
    key), only plays from ``since`` to ``until`` (dates in ``tz``, both included); ``rolling``: see
    :func:`summarize_periods`. ``keys``: only these replays; ``metrics``: skill numbers worked out for them
    (:func:`metrics_frame`) instead of the saved ones. The history of osu! version ``client`` (default: the one the
    player saved most plays of)."""
    who = (player, client or main_version(conn, player))
    df = pd.read_sql_query(f"SELECT * FROM replays WHERE player = ? AND {_CLIENT} = ?", conn, params=who)
    if keys is not None:
        df = df[df["key"].isin(set(keys))]
    saved = "SELECT month, name, value FROM month_metrics WHERE player = ? AND client = ?"
    if metrics is None:
        mm = pd.read_sql_query(saved, conn, params=who)
    else:  # the skill scores worked out for ``keys``, and the saved star levels (of every play of the period)
        stars = pd.read_sql_query(f"{saved} AND {_ONLY_STARS}", conn, params=who)
        mm = pd.concat([metrics, stars], ignore_index=True) if len(stars) else metrics
    return summarize_periods(df, mm, period, since, until, tz or clock.local_tz(), rolling=rolling)


def month_plays(
    conn: sqlite3.Connection,
    player: str,
    month: str,
    period: str = "month",
    tz=None,
    keys=None,
    client: str | None = None,
) -> pd.DataFrame:
    """The plays of one month (or of one week / day: ``period`` and its key), newest first; ``keys``: only these;
    ``client``: of that osu! version (default: the one the player saved most plays of)."""
    who = (player, client or main_version(conn, player))
    if period == "month":
        df = pd.read_sql_query(
            f"SELECT * FROM replays WHERE player = ? AND {_CLIENT} = ? AND month = ? ORDER BY played_at DESC",
            conn,
            params=(*who, month),
        )
    else:
        df = pd.read_sql_query(
            f"SELECT * FROM replays WHERE player = ? AND {_CLIENT} = ? ORDER BY played_at DESC", conn, params=who
        )
        df = df[[period_of(t, period, tz or clock.local_tz()) == month for t in df["played_at"]]]
    if keys is not None:
        df = df[df["key"].isin(set(keys))]
    return mark_full_combos(df)


def metrics_frame(metrics: dict[str, list[Metric] | None]) -> pd.DataFrame:
    """:func:`~osu_coach.domain.progress.periods.period_metrics` as the (month, name, value) rows
    :func:`summarize_periods` reads (like the saved ``month_metrics`` table)."""
    rows = [(key, m.name, m.value) for key, items in metrics.items() for m in items or ()]
    return pd.DataFrame(rows, columns=["month", "name", "value"])


def full_combo(df: pd.DataFrame) -> pd.Series:
    full = df["map_max_combo"].isna() | (df["max_combo"] >= 0.99 * df["map_max_combo"])
    return df["completed"].astype(bool) & (df["nmiss"] == 0) & full


def summarize_periods(
    df: pd.DataFrame,
    metrics: pd.DataFrame,
    period: str = "month",
    since: dt.date | None = None,
    until: dt.date | None = None,
    tz=None,
    rolling: bool = False,
) -> pd.DataFrame:
    """One row per period with plays: counts, star rating, accuracy, skills (``skill_<name>``) etc.
    ``df``: the player's saved plays; ``metrics``: their month_metrics rows (month, name, value).
    Only plays from ``since`` to ``until`` (dates in ``tz``, both included). ``rolling`` (days only): the skills
    are the rolling scores of the last ``ROLLING_DAYS`` days, or the day's own until those have been saved."""
    if df.empty:
        return pd.DataFrame(columns=["month", "plays"])
    local = pd.to_datetime(df["played_at"], utc=True, format="ISO8601").dt.tz_convert(tz or dt.UTC)
    if since is not None:
        df, local = df[local.dt.date >= since], local[local.dt.date >= since]
    if until is not None:
        df, local = df[local.dt.date <= until], local[local.dt.date <= until]
    if df.empty:
        return pd.DataFrame(columns=["month", "plays"])
    if period != "month":
        df = df.assign(month=[period_of(t.to_pydatetime(), period, tz) for t in local])
    df["completed"] = df["completed"].fillna(0).astype(bool)
    first = df.groupby("beatmap_md5")["month"].min()
    g = df.groupby("month")
    out = pd.DataFrame({"plays": g.size(), "maps": g["beatmap_md5"].nunique()})
    out["new_maps"] = first.value_counts().reindex(out.index, fill_value=0)
    out["minutes"] = g["length_s"].sum() / 60
    out["notes"] = g["n_played"].sum()
    out["avg_stars"] = g.apply(
        lambda d: (d["stars"] * d["n_objects"]).sum() / max(d["n_objects"].sum(), 1), include_groups=False
    )
    out["comfort_stars"] = g.apply(lambda d: comfort(_metas(d)).stars, include_groups=False)
    passed = df[_clean_pass(df)].dropna(subset=["stars"])
    out["max_stars_passed"] = passed.groupby("month")["stars"].max()
    hardest = passed.sort_values(["stars", "played_at"], ascending=[False, False]).drop_duplicates("month")
    out["max_stars_passed_map"] = pd.Series(
        [
            play_label(_text(r["title"]), _text(r["artist"]), _text(r["version"]), _text(r["mods"]))
            for r in hardest.to_dict("records")
        ],
        index=hardest["month"],
        dtype=object,
    ).reindex(out.index)
    out["max_stars_fc"] = df[full_combo(df)].groupby("month")["stars"].max()
    out["accuracy"] = g["accuracy"].mean()
    out["misses_per_100"] = g["head_misses"].sum() / g["n_played"].sum().clip(lower=1) * 100
    out["ur"] = g["ur"].median()
    mm = _keyed(metrics, None if period == "month" else period)
    sm = _keyed(metrics, ROLLING) if rolling and period == "day" else mm
    if (sm["name"] == SKILL_REFERENCE).sum() == 0:  # rolling scores not saved yet (analysed by an older version)
        sm = mm
    rated = set(sm.loc[sm["name"] == SKILL_REFERENCE, "month"])  # skill scores of this rating scale
    for name in [f"skill_{k}" for k in SKILLS] + [SKILL_REFERENCE, "stream_bpm", "ur_single", "aim_err"]:
        src = sm if name.startswith("skill_") else mm
        vals = src[src["name"] == name].set_index("month")["value"]
        if name.startswith("skill_"):
            vals = vals[vals.index.isin(rated)]
        out[name] = vals.reindex(out.index).astype(float)
    # the star levels: rolling ones too (they are saved by the same rebuild), else the period's own
    stars = _keyed(metrics, ROLLING) if rolling and period == "day" else mm
    for name in [f"{STAR_PREFIX}{k}{part}" for k in SKILLS for part in ("", "_low", "_high")]:
        vals = stars[stars["name"] == name].set_index("month")["value"]
        out[name] = vals[~vals.index.duplicated()].reindex(out.index).astype(float)
    out["few_plays"] = out["plays"] < FEW_PLAYS
    return out.sort_index().reset_index().rename(columns={"index": "month"})


def _keyed(metrics: pd.DataFrame, kind: str | None) -> pd.DataFrame:
    """The metric rows of one kind of period (None: months, whose keys have no prefix), keyed without the prefix."""
    if kind is None:
        return metrics[~metrics["month"].str.contains(":")]
    prefix = f"{kind}:"
    return metrics[metrics["month"].str.startswith(prefix)].assign(month=lambda d: d["month"].str[len(prefix) :])


def mark_full_combos(df: pd.DataFrame) -> pd.DataFrame:
    """Plays with ``completed`` as bool and an ``fc`` column."""
    df["completed"] = df["completed"].fillna(0).astype(bool)
    df["fc"] = full_combo(df)
    return df


def _metas(rows: pd.DataFrame) -> list[ReplayMeta]:
    """Saved play rows as replay metas (only the fields the comfort level reads matter)."""
    return [
        ReplayMeta.from_dict({k: v for k, v in r.items() if not (isinstance(v, float) and math.isnan(v))})
        for r in rows.to_dict("records")
    ]


def _clean_pass(df: pd.DataFrame) -> pd.Series:
    """Finished plays with at most 5 misses per 100 notes (:func:`~osu_coach.domain.player.levels.clean_pass`)."""
    per_100 = df["head_misses"] / df["n_objects"].clip(lower=1) * 100
    return df["completed"].astype(bool) & (per_100 <= CLEAN_PASS_MISSES_PER_100)
