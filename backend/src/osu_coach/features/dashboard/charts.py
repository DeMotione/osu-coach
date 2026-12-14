"""Chart-ready aggregations of a :class:`~osu_coach.domain.player.Profile` and of one play.

These are the numbers behind the app's charts that aren't part of the profile itself: where on the playfield the
player misses, the hit-timing histogram, streams binned along the map / the session, slider misses by length
and speed, hit results by approach rate, and a weighted random sample of clicks. All of them work on the
profile's notes as a data frame (:mod:`osu_coach.common.frames`) and respect the difficulty weights (column ``w``).
"""

from __future__ import annotations

import datetime as dt
import math

import numpy as np
import pandas as pd

from osu_coach.common import frames
from osu_coach.common.weighted import played_notes
from osu_coach.domain.player import Profile

# ------------------------------------------------------------------ helpers


def played(p: Profile) -> pd.DataFrame:
    """Notes that were reached in the play, without spinners."""
    return played_notes(frames.objects(p))


def weights(df: pd.DataFrame) -> np.ndarray:
    """Difficulty weight of every row (its replay's weight), 1 if there are none."""
    return df["w"].to_numpy(float) if "w" in df else np.ones(len(df))


# ------------------------------------------------------------------ aim
PLAYFIELD_W, PLAYFIELD_H = 512, 384
HEAT_COLS, HEAT_ROWS = 32, 24  # cells over the playfield: 16 osu!px each
HEAT_SIGMA = 1.5  # cells a note spreads into its neighbours (a Gaussian): a spot, not single cells
HEAT_MIN_NOTES = 4.0  # notes (spread, not weighted) a cell needs before its share counts
HEAT_PRIOR = 30.0  # notes of the player's average share every cell starts with: a few notes don't make a hot spot
HEAT_KINDS = ("misses", "slider_ends")


def _blur(a: np.ndarray, sigma: float) -> np.ndarray:
    """``a`` smoothed with a Gaussian of ``sigma`` cells, each axis in turn (outside the playfield counts as empty)."""
    r = int(math.ceil(3 * sigma))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    a = np.apply_along_axis(lambda v: np.convolve(v, k, mode="same"), 0, a)
    return np.apply_along_axis(lambda v: np.convolve(v, k, mode="same"), 1, a)


def aim_heat(O: pd.DataFrame, kind: str) -> dict:
    """Where on the playfield (as the player saw it, y down) the player misses, as a share of what was there:
    ``misses``: the notes missed, at the note; ``slider_ends``: the ends missed of the sliders whose head was hit, at
    the end. ``rate[row][col]`` (0–1) on :data:`HEAT_COLS` × :data:`HEAT_ROWS` cells, smoothed; NaN where fewer than
    :data:`HEAT_MIN_NOTES` were. Weighted like the rest of the page (column ``w``); every cell's share is pulled
    towards the average by :data:`HEAT_PRIOR` notes, so a cell of few notes shows a spot only if it is clearly one."""
    P = played_notes(O) if len(O) else O
    if kind == "slider_ends":
        P = P[(P["kind"] == "slider") & P["head_hit"].astype(bool)] if len(P) else P
        x, y = ("end_x", "end_y")
        missed = P["end_missed"].astype(bool).to_numpy() if len(P) else np.zeros(0, bool)
    else:
        x, y = ("x", "y")
        missed = ~P["head_hit"].astype(bool).to_numpy() if len(P) else np.zeros(0, bool)
    bins_x, bins_y = np.linspace(0, PLAYFIELD_W, HEAT_COLS + 1), np.linspace(0, PLAYFIELD_H, HEAT_ROWS + 1)
    px = P[x].to_numpy(float).clip(0, PLAYFIELD_W - 0.1) if len(P) else np.zeros(0)
    py = P[y].to_numpy(float).clip(0, PLAYFIELD_H - 0.1) if len(P) else np.zeros(0)
    w = weights(P)

    def hist(keep: np.ndarray, wt: np.ndarray | None) -> np.ndarray:
        h, _, _ = np.histogram2d(px[keep], py[keep], bins=[bins_x, bins_y], weights=None if wt is None else wt[keep])
        return _blur(h, HEAT_SIGMA)

    every = np.ones(len(P), bool)
    seen = hist(every, w)
    lost = hist(missed, w)
    count = hist(every, None)
    total = float(w.sum())
    average = float(w[missed].sum() / total) if total > 0 else math.nan
    # a cell's share rests on the notes of its neighbourhood: about 4πσ² cells' worth of what the blurred count says, so
    # the prior's notes are that much fewer in its units (at the cell's own mean weight)
    prior = HEAT_PRIOR / (4 * math.pi * HEAT_SIGMA**2) * seen / np.maximum(count, 1e-12)
    shrunk = (lost + prior * (average if total > 0 else 0.0)) / np.maximum(seen + prior, 1e-12)
    rate = np.where(count >= HEAT_MIN_NOTES, shrunk, np.nan)
    return {
        "rate": rate.T.tolist(),
        "average": average,
        "notes": len(P),
        "misses": int(missed.sum()),
        "plays": int(P["replay_key"].nunique()) if len(P) and "replay_key" in P else 0,
    }


def notes_of_plays(
    p: Profile,
    stars: tuple[float | None, float | None] = (None, None),
    since: dt.datetime | None = None,
    until: dt.datetime | None = None,
) -> pd.DataFrame:
    """The notes (``p.objects``) of the plays rated ``stars`` (low, high ★, both included; ``None``: no limit) and
    played from ``since`` up to ``until`` (not included; naive times are UTC, as in replays). Plays without a star
    rating or a date are left out once that is limited."""
    R = frames.replays(p)
    keep = np.ones(len(R), bool)
    low, high = stars
    if low is not None or high is not None:
        s = pd.to_numeric(R["stars"], errors="coerce").to_numpy(float) if "stars" in R else np.full(len(R), np.nan)
        keep &= (s >= (-np.inf if low is None else low - 1e-9)) & (s <= (np.inf if high is None else high + 1e-9))
    if since is not None or until is not None:
        d = pd.to_datetime(R["date"], utc=True, errors="coerce") if "date" in R else pd.Series(pd.NaT, index=R.index)
        if since is not None:
            keep &= (d >= _utc(since)).to_numpy(bool)
        if until is not None:
            keep &= (d < _utc(until)).to_numpy(bool)
    O = frames.objects(p)
    return O[O["replay_key"].isin(R.loc[keep, "key"])]


def _utc(t: dt.datetime) -> pd.Timestamp:
    ts = pd.Timestamp(t)
    return ts.tz_localize("UTC") if ts.tzinfo is None else ts.tz_convert("UTC")


# ------------------------------------------------------------------ tapping
TIMING_RANGE_MS = 150
TIMING_BIN_MS = 3


def timing_histogram(p: Profile) -> dict:
    """Weighted hit counts per :data:`TIMING_BIN_MS` ms of hit error (real time, −150…+150 ms), one series
    per result (300 / 100 / 50), the weighted average error, each result's share of the hits and ``total`` =
    the weight of all hits shown (a bin's share of all hits = its count / total)."""
    P = played(p)
    H = P[P["head_hit"]].dropna(subset=["err_real"])
    H = H[H["err_real"].abs() <= TIMING_RANGE_MS]
    edges = np.arange(-TIMING_RANGE_MS, TIMING_RANGE_MS + TIMING_BIN_MS, TIMING_BIN_MS)
    counts, shares = {}, {}
    for res in (300, 100, 50):
        sel = H["head_result"] == res
        c, _ = np.histogram(H.loc[sel, "err_real"], bins=edges, weights=weights(H[sel]))
        counts[res] = c.tolist()
        shares[res] = float(weights(H[sel]).sum())
    scored = sum(shares.values())
    total = float(weights(H).sum())
    mean = float(np.average(H["err_real"], weights=weights(H))) if len(H) and total > 0 else math.nan
    return {
        "centers": ((edges[:-1] + edges[1:]) / 2).tolist(),
        "counts": counts,
        "total": total,
        "shares": {r: (v / scored if scored else math.nan) for r, v in shares.items()},
        "mean": mean,
    }


STREAM_BAND = 20  # BPM per band in "streams over time"
STREAM_BAND_MIN = 200  # notes a band needs to be offered
STREAM_MIN_NOTES = 100  # stream notes needed for the chart at all
STREAM_BIN_MIN = 30  # notes a point needs
STREAM_UR_MIN = 20  # hits a point needs for its UR
STREAM_STEPS = {"map": ("map_min", 0.5), "session": ("session_min", 5.0)}  # minutes per point
SESSION_GAP_S = 3600


def stream_notes(p: Profile) -> pd.DataFrame:
    """Stream / burst notes (7+ in a row) with the minute in the map, the minute in the session (plays less
    than an hour apart) and a :data:`STREAM_BAND`-BPM band."""
    P = played(p)
    S = P[P["pattern"].isin(["stream", "burst", "spaced"]) & P["stream_bpm"].notna() & (P["run_len"] >= 7)].copy()
    if S.empty:
        return S
    S["map_min"] = S["time"] / 60000.0
    dates = frames.replays(p).set_index("key")["date"]
    order = dates.sort_values()
    start, last, sess = {}, None, None
    for k, d in order.items():
        if last is None or (d - last).total_seconds() > SESSION_GAP_S:
            sess = d
        start[k], last = sess, d
    S["session_min"] = [
        ((dates[k] - start[k]).total_seconds() + t / 1000) / 60.0 for k, t in zip(S["replay_key"], S["time"])
    ]
    S["band"] = (S["stream_bpm"] // STREAM_BAND * STREAM_BAND).astype(int)
    return S


def stream_bins(S: pd.DataFrame, xcol: str, step: float) -> pd.DataFrame:
    """Per time bin: weighted miss rate (%), UR (each play's own average taken out first, so different plays
    don't inflate it) and notes. ``x`` = start of the bin."""
    rows = []
    S = S.assign(
        xb=(S[xcol] // step * step), err0=S["err_real"] - S.groupby("replay_key")["err_real"].transform("mean")
    )
    for xb, g in S.groupby("xb"):
        h = g["head_hit"].astype(bool) & g["err0"].notna()
        if len(g) < STREAM_BIN_MIN:
            continue
        w = g["w"].to_numpy(float) if "w" in g else np.ones(len(g))
        miss = float(np.average(~g["head_hit"].astype(bool), weights=w)) if w.sum() else math.nan
        ur = (
            float(np.sqrt(np.average(g.loc[h, "err0"] ** 2, weights=g.loc[h, "w"]))) * 10
            if h.sum() >= STREAM_UR_MIN
            else math.nan
        )
        rows.append({"x": float(xb), "miss_rate": miss * 100, "ur": ur, "n": int(len(g))})
    return pd.DataFrame(rows, columns=["x", "miss_rate", "ur", "n"])


def stream_time_series(p: Profile) -> dict | None:
    """Streams over time: for all streams together (``"overall"``) and every BPM band with
    :data:`STREAM_BAND_MIN`+ notes, the bins of :func:`stream_bins` along the map and along the session.
    None with fewer than :data:`STREAM_MIN_NOTES` stream notes."""
    S = stream_notes(p)
    if S.empty or len(S) < STREAM_MIN_NOTES:
        return None
    counts = S["band"].value_counts()
    bands = sorted(int(b) for b in counts.index if counts[b] >= STREAM_BAND_MIN)
    out = {"bands": bands, "band_width": STREAM_BAND, "notes": int(len(S)), "series": {}}
    for along, (xcol, step) in STREAM_STEPS.items():
        series = {"overall": stream_bins(S, xcol, step)}
        for b in bands:
            series[str(b)] = stream_bins(S[S["band"] == b], xcol, step)
        out["series"][along] = {"step": step, "lines": series}
    return out


def fall_behind_by_speed(cb: pd.DataFrame | None) -> dict:
    """Per stream speed (``curves_bpm`` of the stamina-in-long-streams result): error at the first and last
    point (% of the time between notes), the last note measured, and the speed where it rises most."""
    if cb is None or len(cb) < 3:
        return {"groups": [], "worst": None}
    last = (
        cb.sort_values("pos")
        .groupby("group")
        .agg(first=("rel_err", "first"), last=("rel_err", "last"), notes=("pos", "max"))
    )
    last["rise"] = last["last"] - last["first"]
    worst = last["rise"].idxmax() if len(last) else None
    groups = [
        {
            "group": str(g),
            "first": float(r["first"]),
            "last": float(r["last"]),
            "notes": int(r["notes"]),
            "rise": float(r["rise"]),
        }
        for g, r in last.iterrows()
    ]
    return {"groups": groups, "worst": str(worst) if worst is not None and last.loc[worst, "rise"] > 3 else None}


# ------------------------------------------------------------------ sliders & reading
SLIDER_LEN_TOP = 8  # slider path, whole circle diameters: the last step is "8 and longer"
SLIDER_SPEED_TOP = 16  # ball speed, whole circle diameters per second: the last step is "16 and faster"
SLIDER_MIN = 100  # sliders needed for the chart


def slider_cells(S: pd.DataFrame) -> pd.DataFrame:
    """Sliders counted by their length (``len_d``, circle diameters) and speed (``speed_d``, diameters per second), in
    whole steps: how many were played (``n``), missed at the head (``head``) and hit there but broken later
    (``broke``). Plain counts, not weighted by difficulty, so "5 of 68" is what it says; only the steps with sliders."""
    S = S[S["len_d"].notna() & S["speed_d"].notna()]
    head = ~S["head_hit"].astype(bool)
    cells = pd.DataFrame(
        {
            "length": np.minimum(np.floor(S["len_d"].to_numpy(float)), SLIDER_LEN_TOP).astype(int),
            "speed": np.minimum(np.floor(S["speed_d"].to_numpy(float)), SLIDER_SPEED_TOP).astype(int),
            "n": 1,
            "head": head.to_numpy(int),
            "broke": (S["broke"].fillna(False).astype(bool) & ~head).to_numpy(int),
        }
    )
    return cells.groupby(["length", "speed"], as_index=False).sum()


def slider_misses(p: Profile) -> pd.DataFrame | None:
    """:func:`slider_cells` of the profile's sliders. None with fewer than :data:`SLIDER_MIN` of them."""
    P = played(p)
    S = P[(P["kind"] == "slider") & P["slider_len"].notna()].copy()
    if len(S) < SLIDER_MIN:
        return None
    d = (2 * S["radius"]).replace(0, np.nan)
    S["len_d"] = S["slider_len"] / d
    S["speed_d"] = S["slider_vel_real"] * 1000 / d
    return slider_cells(S)


AR_MIN_NOTES = 200  # notes needed for the chart
AR_BIN_MIN = 100  # notes a bar needs


def hits_by_ar(p: Profile) -> pd.DataFrame:
    """300s / 100s / 50s / misses (% of the notes, weighted) per approach rate (with mods, in 0.5 steps)."""
    P = played(p)
    H = P[(P["kind"] != "spinner") & P["map_ar"].notna()].copy()
    cols = ["ar", "n", "plays", "300", "100", "50", "miss"]
    if len(H) < AR_MIN_NOTES:
        return pd.DataFrame(columns=cols)
    H["ar"] = np.floor(H["map_ar"].astype(float) * 2) / 2
    rows = []
    for ar, g in H.groupby("ar"):
        if len(g) < AR_BIN_MIN:
            continue
        w = g["w"].to_numpy(float)
        res = g["head_result"].where(g["head_hit"].astype(bool), 0)
        row = {"ar": float(ar), "n": int(len(g)), "plays": int(g["replay_key"].nunique())}
        for r, name in ((300, "300"), (100, "100"), (50, "50"), (0, "miss")):
            row[name] = float(np.average(res == r, weights=w)) * 100
        rows.append(row)
    return pd.DataFrame(rows, columns=cols)
